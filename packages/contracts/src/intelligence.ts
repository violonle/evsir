import { z } from "zod";
import type { FeedItemSummary } from "./site.ts";

export const GraphEntitySchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  description: z.string().nullable(),
  aliases: z.array(z.string()),
  mentionCount: z.number().int().nonnegative(),
  latestAt: z.string(),
});
export type GraphEntity = z.infer<typeof GraphEntitySchema>;

export const GraphRelationSchema = z.object({
  entity: GraphEntitySchema,
  kind: z.literal("co_mentioned"),
  confidence: z.number().min(0).max(1),
  evidenceCount: z.number().int().nonnegative(),
  latestAt: z.string(),
  sourceArticle: z.object({ id: z.string(), title: z.string() }).nullable(),
});
export type GraphRelation = z.infer<typeof GraphRelationSchema>;

export const GraphNetworkRelationSchema = z.object({
  source: z.string(),
  target: z.string(),
  relationType: z.string(),
  confidence: z.number().min(0).max(1),
  evidenceCount: z.number().int().nonnegative(),
  latestAt: z.string(),
});
export type GraphNetworkRelation = z.infer<typeof GraphNetworkRelationSchema>;

export const GraphNetworkSchema = z.object({
  entities: z.array(GraphEntitySchema),
  relations: z.array(GraphNetworkRelationSchema),
});
export type GraphNetwork = z.infer<typeof GraphNetworkSchema>;

export const GraphEvidenceSchema = z.object({
  articleId: z.string(),
  title: z.string(),
  summary: z.string().nullable(),
  sourceName: z.string(),
  timelineAt: z.string(),
  storyPublicId: z.string().nullable(),
});
export type GraphEvidence = z.infer<typeof GraphEvidenceSchema>;

export const EntityGraphSchema = z.object({
  entity: GraphEntitySchema,
  relations: z.array(GraphRelationSchema),
  evidence: z.array(GraphEvidenceSchema),
});
export type EntityGraph = z.infer<typeof EntityGraphSchema>;

export const ThreadSummarySchema = z.object({
  slug: z.string(),
  name: z.string(),
  group: z.enum(["company", "field", "genre"]),
  description: z.string(),
  itemCount: z.number().int().nonnegative(),
  latestAt: z.string().nullable(),
  preview: z.array(z.object({ articleId: z.string(), title: z.string(), sourceName: z.string(), publishedAt: z.string() })).max(3),
});
export type ThreadSummary = z.infer<typeof ThreadSummarySchema>;

export const ThreadEntrySchema = z.object({
  key: z.string(),
  storyPublicId: z.string().nullable(),
  title: z.string(),
  summary: z.string().nullable(),
  latestArticleId: z.string(),
  latestAt: z.string(),
  reportCount: z.number().int().positive(),
});
export type ThreadEntry = z.infer<typeof ThreadEntrySchema>;

export const ThreadDetailSchema = z.object({
  thread: ThreadSummarySchema,
  signals: z.array(z.custom<FeedItemSummary>()),
});
export type ThreadDetail = z.infer<typeof ThreadDetailSchema>;

export const TopicTrendSchema = z.object({
  slug: z.string(),
  name: z.string(),
  group: z.enum(["company", "field", "genre"]),
  description: z.string(),
  recentCount: z.number().int().nonnegative(),
  previousCount: z.number().int().nonnegative(),
  changeCount: z.number().int(),
  changePercent: z.number().int().nullable(),
  direction: z.enum(["up", "down", "flat", "new"]),
  dailyCounts: z.array(z.object({ date: z.string(), count: z.number().int().nonnegative() })),
  latestAt: z.string().nullable(),
});
export type TopicTrend = z.infer<typeof TopicTrendSchema>;

export interface TrendDetail {
  trend: z.infer<typeof TopicTrendSchema>;
  developments: z.infer<typeof ThreadEntrySchema>[];
  signals: FeedItemSummary[];
}

export interface MomentumSignal {
  item: FeedItemSummary;
  momentumScore: number;
  trendScore: number;
  importanceScore: number;
  topicCount: number;
}

export interface MomentumSignalsResponse {
  signals: MomentumSignal[];
  generatedAt: string;
}

export const TrendReportPeriodSchema = z.enum(["seven_days", "thirty_days", "ninety_days", "one_eighty_days"]);
export type TrendReportPeriod = z.infer<typeof TrendReportPeriodSchema>;

export const TrendReportContentSchema = z.object({
  summary: z.string().min(1).max(1000),
  keyEvents: z.array(z.object({ itemId: z.string(), title: z.string(), sourceName: z.string(), timelineAt: z.string() })).max(6),
  keyCompanies: z.array(z.string()).max(8),
  trendScore: z.number().min(0).max(100),
  futureOutlook: z.string().max(600),
});
export type TrendReportContent = z.infer<typeof TrendReportContentSchema>;

export interface TrendReportView {
  period: TrendReportPeriod;
  generatedAt: string;
  revision: number;
  content: TrendReportContent | null;
}

export interface TrendReportsView {
  premium: boolean;
  reports: TrendReportView[];
}
