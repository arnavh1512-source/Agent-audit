/**
 * Accuracy maths for spec 19. Pure: labels and predictions in, metrics out.
 * Micro-averaged overall numbers (every page × category decision counts once).
 */

export type Counts = { tp: number; fp: number; fn: number; precision: number | null; recall: number | null; f1: number | null };
export type Disagreement = { page: string; category: string; kind: "missed" | "false alarm" };
export type Metrics = { byCategory: Record<string, Counts>; overall: Counts; disagreements: Disagreement[] };

function counts(tp: number, fp: number, fn: number): Counts {
  const precision = tp + fp === 0 ? null : tp / (tp + fp);
  const recall = tp + fn === 0 ? null : tp / (tp + fn);
  const f1 = precision === null || recall === null ? null : precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { tp, fp, fn, precision, recall, f1 };
}

/** truth and predicted map each page to the categories it has / that were reported. */
export function metrics(categories: string[], truth: Record<string, string[]>, predicted: Record<string, string[]>): Metrics {
  const byCategory: Record<string, Counts> = {};
  const disagreements: Disagreement[] = [];
  let TP = 0;
  let FP = 0;
  let FN = 0;
  const pages = Object.keys(truth).sort();
  for (const category of categories) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const page of pages) {
      const isTrue = truth[page].includes(category);
      const said = (predicted[page] ?? []).includes(category);
      if (isTrue && said) tp++;
      else if (!isTrue && said) {
        fp++;
        disagreements.push({ page, category, kind: "false alarm" });
      } else if (isTrue && !said) {
        fn++;
        disagreements.push({ page, category, kind: "missed" });
      }
    }
    byCategory[category] = counts(tp, fp, fn);
    TP += tp;
    FP += fp;
    FN += fn;
  }
  disagreements.sort((a, b) => a.page.localeCompare(b.page) || a.category.localeCompare(b.category));
  return { byCategory, overall: counts(TP, FP, FN), disagreements };
}
