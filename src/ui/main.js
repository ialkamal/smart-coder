const form = document.getElementById('form');
const out = document.getElementById('output');

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderSection(title, content) {
  return `<section style="margin-bottom:1.5rem"><h2 style="margin-bottom:0.5rem">${title}</h2>${content}</section>`;
}

function renderSummary(summary) {
  const languages = Object.entries(summary || {}).map(
    ([lang, stats]) => `<li><strong>${lang}</strong>: ${stats.files} files, ${stats.lines} lines, ${stats.todos} TODOs</li>`
  ).join('');
  return `<p>The repository contains ${Object.values(summary || {}).reduce((sum, v) => sum + (v.files || 0), 0)} source files across ${Object.keys(summary || {}).length} languages.</p><ul style="margin-top:0.5rem">${languages}</ul>`;
}

function renderTopFiles(files) {
  if (!files || files.length === 0) return '<p>No file hotspots detected.</p>';
  const rows = files.map((file) => `
    <tr>
      <td>${escapeHtml(file.path)}</td>
      <td>${file.language}</td>
      <td>${file.lines}</td>
      <td>${file.complexityEstimate}</td>
      <td>${file.maxFunctionLines}</td>
    </tr>
  `).join('');
  return `
    <p>Top files by size/complexity:</p>
    <div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:0.95rem">
      <thead>
        <tr style="text-align:left;border-bottom:1px solid #ddd">
          <th>File</th><th>Lang</th><th>Lines</th><th>Complexity</th><th>Max function lines</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table></div>
  `;
}

function renderLinterStatus(linters) {
  if (!linters) return '<p>No linter results were returned.</p>';
  const lines = Object.entries(linters).map(([name, result]) => {
    if (!result) return `<li><strong>${name}</strong>: no result</li>`;
    if (result.skipped) return `<li><strong>${name}</strong>: skipped (${escapeHtml(result.reason)})</li>`;
    if (result.error) return `<li><strong>${name}</strong>: error — ${escapeHtml(result.error)}</li>`;
    const count = Array.isArray(result) ? result.length : 'available';
    return `<li><strong>${name}</strong>: ${count} issues reported</li>`;
  }).join('');
  return `<ul style="margin-top:0.5rem">${lines}</ul>`;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = document.getElementById('git_url').value;
  out.innerHTML = '<p>Running review...</p>';
  try {
    const res = await fetch('/api/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ git_url: url }),
    });
    const json = await res.json();
    if (json.error) {
      out.innerHTML = `<p style="color:#b00"><strong>Error:</strong> ${escapeHtml(json.error)}</p>`;
      return;
    }

    const findings = json.findings || {};
    const summary = findings.byLanguage || {};
    const topFiles = (findings.files || []).slice(0, 5);

    const parts = [];
    parts.push(renderSection('Summary', renderSummary(summary)));
    parts.push(renderSection('Hotspots', renderTopFiles(topFiles)));
    parts.push(renderSection('Linter status', renderLinterStatus(findings.linters)));
    if (json.summaryPath) {
      parts.push(`<p>Generated checklist file: <strong>${escapeHtml(json.summaryPath)}</strong></p>`);
    }
    if (json.review) {
      parts.push(renderSection('LLM Review', `<pre style="white-space:pre-wrap;margin:0;padding:0;">${escapeHtml(json.review)}</pre>`));
    }
    out.innerHTML = parts.join('');
  } catch (err) {
    out.innerHTML = `<p style="color:#b00"><strong>Error:</strong> ${escapeHtml(err)}</p>`;
  }
});
