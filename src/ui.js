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
    return `Pronta 💗 ${row.width}×${row.height} px · ${formatBytes(row.blob.size)}`;
  }
  if (row.status === 'error') return row.message;
  return STATUS_TEXT[row.status];
}

export function renderList(listEl, rows, onDownload) {
  listEl.replaceChildren(
    ...rows.map((row) => {
      const li = document.createElement('li');
      li.className = 'row';
      li.dataset.status = row.status;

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
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'calm-btn calm-btn--secondary row__download';
        btn.textContent = 'Scarica';
        btn.addEventListener('click', () => onDownload(row));
        li.append(btn);
      }
      return li;
    }),
  );
}
