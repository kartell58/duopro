/**
 * Reward-bundle helpers.
 *
 * Gem rewards arrive in two shapes inside `rewardBundles`:
 *   - a direct currency reward:  { currency: 'GEMS', amount: 15 }
 *   - a tiered chest:            { items: [{ itemType: 'GEM', amount: 5 }] }
 *
 * Both are claimed with `PUT /rewards/users/{id}/consume/{rewardId}`.
 */

export function collectGemRewards(bundles) {
  const collected = [];
  if (!Array.isArray(bundles)) return collected;

  for (const bundle of bundles) {
    const rewards = Array.isArray(bundle?.rewards) ? bundle.rewards : [];
    for (const reward of rewards) {
      if (!reward || reward.consumed || !reward.id) continue;

      const source = bundle.rewardBundleType || 'unknown';

      if (reward.currency === 'GEMS' && Number(reward.amount) > 0) {
        collected.push({ id: reward.id, amount: Number(reward.amount), source, kind: 'gems' });
        continue;
      }

      const items = Array.isArray(reward.items) ? reward.items : [];
      for (const item of items) {
        if (item?.itemType === 'GEM' && Number(item.amount) > 0) {
          collected.push({ id: reward.id, amount: Number(item.amount), source, kind: 'chest' });
          break;
        }
      }
    }
  }

  return collected;
}

export function summarizeGemRewards(bundles) {
  const rewards = collectGemRewards(bundles);
  const total = rewards.reduce((sum, reward) => sum + reward.amount, 0);
  return { count: rewards.length, total, rewards };
}
