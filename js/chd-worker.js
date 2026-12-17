/* One of the workers js/disc.js shares a .chd out among: it compresses the hunks of each job it
 * is given, or reads the whole disc for its SHA-1. The files come once, in the first message. */
import { encodeJob, hashDisc } from "./chd.js";

let files = null;

onmessage = async ({ data: m }) => {
  if (m.files) files = m.files;
  try {
    if (m.hash) postMessage({ sum: await hashDisc(files, m.hash, (n) => postMessage({ tick: n })) });
    if (m.job) {
      const result = await encodeJob(files, m.job);
      postMessage({ n: m.n, result }, [result.data.buffer]);
    }
  } catch (e) {
    postMessage({ error: String((e && e.message) || e) });
  }
};
