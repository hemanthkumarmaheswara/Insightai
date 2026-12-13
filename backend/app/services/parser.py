import io
import re
from typing import Dict, Any, List, Optional, Tuple, Union
import numpy as np
import pandas as pd
import pypdf
import docx

try:
    from app.core.exceptions import ValidationException
    from app.core.logging import logger
except ImportError:
    from backend.app.core.exceptions import ValidationException
    from backend.app.core.logging import logger


class DatasetPreviewData:
    def __init__(
        self,
        filename: str,
        file_type: str,
        total_rows: int,
        total_columns: int,
        column_names: List[str],
        data_types: Dict[str, str],
        preview_rows: List[Dict[str, Any]],
    ):
        self.filename = filename
        self.file_type = file_type
        self.total_rows = total_rows
        self.total_columns = total_columns
        self.column_names = column_names
        self.data_types = data_types
        self.preview_rows = preview_rows

    def to_dict(self) -> Dict[str, Any]:
        return {
            "category": "dataset",
            "filename": self.filename,
            "file_type": self.file_type,
            "total_rows": self.total_rows,
            "total_columns": self.total_columns,
            "column_names": self.column_names,
            "data_types": self.data_types,
            "preview_rows": self.preview_rows,
        }


class DocumentPreviewData:
    def __init__(
        self,
        filename: str,
        file_type: str,
        extracted_text: str,
        page_count: Optional[int] = None,
        needs_ocr: bool = False,
        ocr_message: Optional[str] = None,
        processing_status: str = "indexed",
    ):
        self.filename = filename
        self.file_type = file_type
        self.extracted_text = extracted_text
        self.page_count = page_count
        self.character_count = len(extracted_text)
        self.word_count = len(re.findall(r"\b\w+\b", extracted_text))
        self.needs_ocr = needs_ocr
        self.ocr_message = ocr_message
        self.processing_status = processing_status

    def to_dict(self) -> Dict[str, Any]:
        return {
            "category": "document",
            "filename": self.filename,
            "file_type": self.file_type,
            "extracted_text": self.extracted_text,
            "page_count": self.page_count,
            "character_count": self.character_count,
            "word_count": self.word_count,
            "needs_ocr": self.needs_ocr,
            "ocr_message": self.ocr_message,
            "processing_status": self.processing_status,
        }


def parse_structured_dataset(file_bytes: bytes, filename: str, ext: str) -> DatasetPreviewData:
    """
    Parses CSV and Excel files using Pandas.
    Extracts column names, data types, dimensions, and first 20 rows sanitized for JSON.
    """
    if len(file_bytes) == 0:
        raise ValidationException("The uploaded dataset file is empty (0 bytes).")

    df = None
    if ext == "csv":
        # Multi-encoding check for CSV
        encodings = ["utf-8", "utf-8-sig", "latin-1", "cp1252"]
        last_error = None
        for enc in encodings:
            try:
                # Try auto-detect separator
                df = pd.read_csv(io.BytesIO(file_bytes), encoding=enc, sep=None, engine="python")
                break
            except Exception as e:
                last_error = e
                try:
                    df = pd.read_csv(io.BytesIO(file_bytes), encoding=enc)
                    break
                except Exception as e2:
                    last_error = e2

        if df is None:
            raise ValidationException(
                message=f"Could not parse CSV file. Ensure it is a valid delimiter-separated table. Error: {str(last_error)}",
                details={"filename": filename},
            )

    elif ext in ("xlsx", "xls"):
        try:
            df = pd.read_excel(io.BytesIO(file_bytes), engine="openpyxl")
        except Exception as e:
            raise ValidationException(
                message=f"Could not parse Excel workbook. Ensure the sheet is uncorrupted and not password-protected. Error: {str(e)}",
                details={"filename": filename},
            )
    else:
        raise ValidationException(f"Unsupported structured file type: .{ext}")

    # Clean DataFrame columns and structure
    df.columns = [str(col).strip() if str(col).strip() else f"Unnamed_{i}" for i, col in enumerate(df.columns)]
    
    total_rows = int(len(df))
    total_columns = int(len(df.columns))
    column_names = list(df.columns)
    data_types = {col: str(df[col].dtype) for col in df.columns}

    # Extract first 20 rows with NaN / NaT / infinite / datetime values sanitized for JSON
    def _sanitize_cell(val: Any) -> Any:
        if val is None:
            return None
        try:
            if pd.isna(val):
                return None
        except Exception:
            pass
        if isinstance(val, float) and (np.isnan(val) or np.isinf(val)):
            return None
        if hasattr(val, "isoformat"):
            return val.isoformat()
        if isinstance(val, (np.integer,)):
            return int(val)
        if isinstance(val, (np.floating,)):
            return float(val)
        if isinstance(val, (np.bool_,)):
            return bool(val)
        return val

    preview_df = df.head(20).copy()
    preview_df = preview_df.map(_sanitize_cell)

    preview_rows = preview_df.to_dict(orient="records")

    return DatasetPreviewData(
        filename=filename,
        file_type=ext,
        total_rows=total_rows,
        total_columns=total_columns,
        column_names=column_names,
        data_types=data_types,
        preview_rows=preview_rows,
    )


def parse_unstructured_document(file_bytes: bytes, filename: str, ext: str) -> DocumentPreviewData:
    """
    Extracts text from PDF (pypdf), DOCX (python-docx), and TXT with safe encoding handling.
    Detects scanned PDFs that need OCR.
    """
    if len(file_bytes) == 0:
        raise ValidationException("The uploaded document file is empty (0 bytes).")

    extracted_text = ""
    page_count: Optional[int] = None
    needs_ocr = False
    ocr_message = None
    processing_status = "indexed"

    if ext == "pdf":
        try:
            reader = pypdf.PdfReader(io.BytesIO(file_bytes))
            if reader.is_encrypted:
                raise ValidationException("Encrypted or password-protected PDF files cannot be processed.")

            page_count = len(reader.pages)
            page_texts = []
            for idx, page in enumerate(reader.pages):
                txt = page.extract_text() or ""
                if txt.strip():
                    page_texts.append(f"--- Page {idx + 1} ---\n{txt.strip()}")

            extracted_text = "\n\n".join(page_texts)

            # Check if scanned PDF with minimal or no embedded text
            if page_count > 0 and len(extracted_text.strip()) < 30:
                needs_ocr = True
                ocr_message = "This document appears to be a scanned PDF or contains only raster images. Text could not be extracted directly and requires OCR processing."
                processing_status = "ocr_required"
                extracted_text = (
                    f"[SCANNED DOCUMENT NOTICE]\n\n"
                    f"File '{filename}' contains {page_count} page(s) but has no selectable text stream.\n"
                    f"Status: OCR Required.\n\n"
                    f"Optical Character Recognition (OCR) is needed to digitize text from embedded images."
                )

        except ValidationException:
            raise
        except Exception as e:
            raise ValidationException(
                message=f"Failed to extract text from PDF. The document may be corrupted or malformed. Error: {str(e)}",
                details={"filename": filename},
            )

    elif ext == "docx":
        try:
            doc = docx.Document(io.BytesIO(file_bytes))
            paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
            for table in doc.tables:
                for row in table.rows:
                    row_txt = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                    if row_txt:
                        paragraphs.append(row_txt)

            extracted_text = "\n\n".join(paragraphs)
            page_count = None  # DOCX files are dynamic and reflowable

            if not extracted_text.strip():
                extracted_text = "[No text content found in DOCX file]"

        except Exception as e:
            raise ValidationException(
                message=f"Failed to read DOCX document. Ensure it is a valid Word document. Error: {str(e)}",
                details={"filename": filename},
            )

    elif ext == "txt":
        encodings = ["utf-8", "utf-8-sig", "latin-1", "cp1252"]
        decoded_text = None
        for enc in encodings:
            try:
                decoded_text = file_bytes.decode(enc)
                break
            except UnicodeDecodeError:
                continue

        if decoded_text is None:
            raise ValidationException("Unable to decode text file. Ensure it is encoded in UTF-8 or standard ASCII.")

        extracted_text = decoded_text
        page_count = 1

    else:
        raise ValidationException(f"Unsupported document file type: .{ext}")

    return DocumentPreviewData(
        filename=filename,
        file_type=ext,
        extracted_text=extracted_text,
        page_count=page_count,
        needs_ocr=needs_ocr,
        ocr_message=ocr_message,
        processing_status=processing_status,
    )


def parse_and_preview_file(file_bytes: bytes, filename: str) -> Union[DatasetPreviewData, DocumentPreviewData]:
    """
    Main entry point for parsing and extracting preview information for any supported file type.
    """
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext in ("csv", "xlsx", "xls"):
        return parse_structured_dataset(file_bytes, filename, ext)
    elif ext in ("pdf", "docx", "txt"):
        return parse_unstructured_document(file_bytes, filename, ext)
    else:
        raise ValidationException(
            message=f"File extension '.{ext}' is not supported for preview. Supported types: CSV, XLSX, PDF, DOCX, TXT."
        )
