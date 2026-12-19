export function parseSseFrame(frame) {
  let event = 'message';
  const dataLines = [];
  for (const line of String(frame).split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
  }
  const raw = dataLines.join('\n');
  return { event, data: raw ? JSON.parse(raw) : null };
}

export async function* parseAgentEventStream(stream) {
  const dec = new TextDecoder();
  let buf = '';
  for await (const chunk of stream) {
    buf += dec.decode(chunk, { stream: true });
    const frames = buf.split('\n\n');
    buf = frames.pop() ?? '';
    for (const f of frames) {
      if (f.trim()) yield parseSseFrame(f);
    }
  }
  buf += dec.decode();
  if (buf.trim()) yield parseSseFrame(buf);
}
