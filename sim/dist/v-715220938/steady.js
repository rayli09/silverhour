// Fetches a file whole. A connection that goes quiet is dropped and tried again, so a weak signal can't hang the page.
const QUIET = 12000, TRIES = 4;

export async function steady(url) {
  for (let go = 1; ; go++) {
    const stop = new AbortController();
    let timer;
    const heard = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), QUIET); };
    try {
      heard();
      const answer = await fetch(url, { signal: stop.signal });
      if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
      const parts = [], reader = answer.body.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) { heard(); parts.push(part.value); }
      return await new Blob(parts).arrayBuffer();
    } catch (error) {
      if (go === TRIES) throw new Error('The connection is too weak right now.', { cause: error });
      await new Promise((done) => setTimeout(done, go * 500));
    } finally { clearTimeout(timer); }
  }
}
