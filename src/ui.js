const STATUS_TEXT = {
  pending: 'In attesa 🌸',
  working: 'Ci sto lavorando… ✨',
};

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function describe(row) {
  if (row.status === 'done') {
    const lead = row.review ? 'Ritagliata, da rivedere ✨' : row.cutout ? 'Ritagliata e rivista ✨' : 'Pronta 💗';
    const base = `${lead} ${row.width}×${row.height} px · ${formatBytes(row.blob.size)}`;
    return row.warn ? `${base} · ${row.warn}` : base;
  }
  if (row.status === 'error') return row.message;
  return STATUS_TEXT[row.status];
}

export function renderList(listEl, rows, onDownload, onEdit) {
  listEl.replaceChildren(
    ...rows.map((row) => {
      const li = document.createElement('li');
      li.className = 'row';
      li.dataset.status = row.status;
      if (row.status === 'done' && row.review) li.dataset.review = 'true';

      const text = document.createElement('div');
      text.className = 'row__text';
      const name = document.createElement('span');
      name.className = 'row__name';
      name.textContent = row.file.name;
      const info = document.createElement('span');
      info.className = 'row__info calm-muted';
      info.textContent = describe(row);
      text.append(name, info);
      li.append(text);

      if (row.status === 'done') {
        const actions = document.createElement('div');
        actions.className = 'row__actions';
        if (row.cutout) {
          const edit = document.createElement('button');
          edit.type = 'button';
          edit.className = 'calm-btn calm-btn--text row__ritocca';
          edit.textContent = 'Ritocca';
          edit.addEventListener('click', () => onEdit(row));
          actions.append(edit);
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'calm-btn calm-btn--secondary row__download';
        btn.textContent = 'Scarica';
        btn.addEventListener('click', () => onDownload(row));
        actions.append(btn);
        li.append(actions);
      }
      return li;
    }),
  );
}
