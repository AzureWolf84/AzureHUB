const icon = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  inicio: icon('<path d="M3 20V11C3 6 7 3 12 3s9 3 9 8v9h-5v-6c0-2.5-1.5-4-4-4s-4 1.5-4 4v6z"/>'),
  sino: icon('<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>'),
  apps: icon('<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
  arquivos: icon('<path d="M4 20V4h6l2 3h8v13z"/><path d="M12 17v-6m-3 3 3-3 3 3"/>'),
  aparelhos: icon('<rect x="3" y="5" width="12" height="14" rx="2"/><rect x="14" y="9" width="7" height="12" rx="2" fill="var(--bar)"/><path d="M7 16h3"/>'),
  backup: icon('<path d="M4 7v10c0 2 4 3.5 8 3.5s8-1.5 8-3.5V7"/><ellipse cx="12" cy="7" rx="8" ry="3.5"/><path d="M4 12c0 2 4 3.5 8 3.5s8-1.5 8-3.5"/>'),
  ajustes: icon('<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>'),
  min: icon('<path d="M6 17h12"/>'), max: icon('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'), close: icon('<path d="m6.5 6.5 11 11m0-11-11 11"/>'),
  full: icon('<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>'), more: icon('<path d="M12 5.5v.01M12 12v.01M12 18.5v.01" stroke-width="3"/>'),
  busca: icon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>'), star: icon('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>'),
  lock: icon('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'), plus: icon('<path d="M12 5v14M5 12h14"/>'), out: icon('<path d="M13 4h7v7M20 4l-9 9M18 14v6H4V6h6"/>'),
  ponto: icon('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>'), tarefa: icon('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>'),
  nota: icon('<path d="M5 3.5h14v11l-6 6H5z"/><path d="M19 14.5h-6v6M8.5 8.5h7M8.5 12h4"/>'), digitalizar: icon('<path d="M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4M3 12h18"/>'),
  jogar: icon('<path d="M7.5 7h9c3 0 4.5 3 4.5 7 0 2.5-1 4-2.5 4-2 0-2.5-3-4.5-3h-4c-2 0-2.5 3-4.5 3C4 18 3 16.5 3 14c0-4 1.5-7 4.5-7z"/><path d="M8.5 9.500v3M7 11h3M15.5 11v.01M17.5 9.500v.01"/>'), resumo: icon('<circle cx="12" cy="12" r="4"/><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.400M18.4 5.6 17 7M7 17l-1.4 1.4"/>'),
  rota: icon('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>'),
  cards: icon('<rect x="3.5" y="4" width="17" height="7" rx="2"/><rect x="3.5" y="14" width="17" height="6" rx="2"/>'), up: icon('<path d="m6 14 6-6 6 6"/>'), down: icon('<path d="m6 10 6 6 6-6"/>'),
};
