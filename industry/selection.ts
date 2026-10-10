/** EVSir article scoring defaults; the operator can tune publish/feature cutoffs in the admin. */
export const SELECTION = {
  autoPublishScore: 60,
  autoFeatureScore: 85,
  reviewFloor: 40,
  understandFloor: 50,
  weights: {
    importance: 0.4,
    novelty: 0.2,
    trend: 0.2,
    recency: 0.2,
  },
} as const;
