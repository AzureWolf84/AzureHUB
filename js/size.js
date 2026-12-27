export const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace('.', ',')} GB` : `${Math.round(n / 1e6)} MB`);
