import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function saveReport(result, directory, name, pathname) {
  const score = result?.lhr?.categories?.performance?.score;
  if (!result?.lhr || !Array.isArray(result.report) || result.report.length !== 2 ||
      result.report.some(report => typeof report !== 'string' || !report) ||
      result.lhr.runtimeError || typeof score !== 'number' || !Number.isFinite(score)) {
    throw new Error(`Lighthouse did not complete for ${pathname}: ${result?.lhr?.runtimeError?.message || 'missing report or score'}`);
  }
  await writeFile(path.join(directory, `${name}.html`), result.report[0]);
  await writeFile(path.join(directory, `${name}.json`), result.report[1]);
  return score;
}
