export const manifestPath = 'published-models.json';

async function encodeFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  }
  return btoa(chunks.join(''));
}

export async function publishModel({ repo, branch, token, file, model }) {
  const root = 'https://api.github.com/repos/' + repo.split('/').map(encodeURIComponent).join('/');
  const ref = 'heads/' + branch.split('/').map(encodeURIComponent).join('/');
  async function request(path, { method = 'GET', body, raw = false } = {}) {
    const response = await fetch(root + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      redirect: 'error',
      body: body && JSON.stringify(body),
    });
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      throw Object.assign(new Error(details.message || `HTTP ${response.status}`), { status: response.status });
    }
    return response.json();
  }

  const head = (await request('/git/ref/' + ref)).object.sha;
  const base = await request('/git/commits/' + head);
  const models = await request(`/contents/${manifestPath}?ref=${head}`, { raw: true });
  if (!Array.isArray(models)) throw new Error('仓库中的藏品列表格式不正确。');

  const blob = await request('/git/blobs', {
    method: 'POST',
    body: { content: await encodeFile(file), encoding: 'base64' },
  });
  const path = `models/uploads/${crypto.randomUUID()}.glb`;
  const entry = { ...model, model: './' + path };
  const tree = await request('/git/trees', {
    method: 'POST',
    body: {
      base_tree: base.tree.sha,
      tree: [
        { path, mode: '100644', type: 'blob', sha: blob.sha },
        { path: manifestPath, mode: '100644', type: 'blob', content: JSON.stringify([entry, ...models], null, 2) + '\n' },
      ],
    },
  });
  const commit = await request('/git/commits', {
    method: 'POST',
    body: { message: `Add gallery model: ${entry.title}`, tree: tree.sha, parents: [head] },
  });
  try {
    await request('/git/refs/' + ref, {
      method: 'PATCH',
      body: { sha: commit.sha, force: false },
    });
  } catch (error) {
    // The update may have succeeded before the connection dropped.
    const latest = await request('/git/ref/' + ref).catch(() => null);
    if (latest?.object.sha !== commit.sha) throw error;
  }
  return entry;
}
