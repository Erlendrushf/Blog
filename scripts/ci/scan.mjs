import { AxeBuilder } from '@axe-core/playwright';

export async function scanPage(page, label) {
  const result = await new AxeBuilder({ page }).analyze();
  for (const violation of result.violations) {
    console.error(`${label}: ${violation.id} (${violation.impact}): ${violation.help}`);
    for (const node of violation.nodes) console.error(`  ${node.target.join(' ')}`);
  }
  console.log(`${label}: ${result.violations.length} axe violations`);
  return result.violations.length;
}
