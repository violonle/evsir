import assert from "node:assert/strict";
import { test } from "node:test";
import { filterGraphDataByType, type GraphData } from "../apps/web/app/features/graph/filter.ts";

test("entity type filter keeps only matching nodes and internal links", () => {
  const product = { id: "product-a", name: "产品甲", type: "product" };
  const person = { id: "person-a", name: "人物甲", type: "person" };
  const data: GraphData = {
    nodes: [
      { id: "company-a", name: "公司甲", type: "company" },
      { id: "company-b", name: "公司乙", type: "company" },
      product,
      person,
    ],
    links: [
      { source: "company-a", target: "company-b", relationType: "co_mentioned", confidence: 1 },
      { source: "company-a", target: "product-a", relationType: "co_mentioned", confidence: 1 },
      { source: product, target: person, relationType: "co_mentioned", confidence: 1 },
    ],
  };

  const companies = filterGraphDataByType(data, "company");
  assert.deepEqual(companies.nodes.map((node) => node.id), ["company-a", "company-b"]);
  assert.equal(companies.links.length, 1);
  assert.deepEqual(filterGraphDataByType(data, "person").nodes.map((node) => node.id), ["person-a"]);
  assert.equal(filterGraphDataByType(data, "person").links.length, 0);
  assert.equal(filterGraphDataByType(data, "all"), data);
});
