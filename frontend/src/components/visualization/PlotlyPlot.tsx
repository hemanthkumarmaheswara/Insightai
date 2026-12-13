import Plotly from 'plotly.js-dist-min';
import createPlotlyComponent from 'react-plotly.js/factory';

// Create typed Plot component with plotly.js-dist-min for Vite compatibility
const Plot = createPlotlyComponent(Plotly);

export default Plot;
