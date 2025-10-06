import { parseSPF, parseDMARC, getDomainFromEmail } from "../dns.js";
import { test, describe } from "node:test";
import assert from "node:assert";

describe("DNS parsing functions", () => {
  test("parseSPF should handle valid SPF record", () => {
    const txtRecords = ["v=spf1 include:sendgrid.net include:_spf.google.com ~all"];
    const result = parseSPF(txtRecords);
    
    assert.strictEqual(result.has_spf, true);
    assert.strictEqual(result.record, "v=spf1 include:sendgrid.net include:_spf.google.com ~all");
    assert.deepStrictEqual(result.includes, ["sendgrid.net", "_spf.google.com"]);
    assert.ok(result.mechanisms.includes("include:sendgrid.net"));
    assert.ok(result.mechanisms.includes("include:_spf.google.com"));
    assert.ok(result.mechanisms.includes("~all"));
  });

  test("parseSPF should handle missing SPF record", () => {
    const txtRecords = ["some other record", "another record"];
    const result = parseSPF(txtRecords);
    
    assert.strictEqual(result.has_spf, false);
    assert.strictEqual(result.record, null);
    assert.deepStrictEqual(result.mechanisms, []);
    assert.deepStrictEqual(result.includes, []);
  });

  test("parseSPF should handle empty records", () => {
    const txtRecords = [];
    const result = parseSPF(txtRecords);
    
    assert.strictEqual(result.has_spf, false);
    assert.strictEqual(result.record, null);
    assert.deepStrictEqual(result.mechanisms, []);
    assert.deepStrictEqual(result.includes, []);
  });

  test("parseDMARC should handle valid DMARC record", () => {
    const txtRecords = ["v=DMARC1; p=quarantine; rua=mailto:dmarc@example.com; ruf=mailto:dmarc-failures@example.com; pct=100; adkim=r; aspf=r"];
    const result = parseDMARC(txtRecords);
    
    assert.strictEqual(result.has_dmarc, true);
    assert.strictEqual(result.policy, "quarantine");
    assert.deepStrictEqual(result.rua, ["mailto:dmarc@example.com"]);
    assert.deepStrictEqual(result.ruf, ["mailto:dmarc-failures@example.com"]);
    assert.strictEqual(result.pct, 100);
    assert.strictEqual(result.alignment.dkim, "r");
    assert.strictEqual(result.alignment.spf, "r");
  });

  test("parseDMARC should handle DMARC with p=none", () => {
    const txtRecords = ["v=DMARC1; p=none; rua=mailto:dmarc@example.com"];
    const result = parseDMARC(txtRecords);
    
    assert.strictEqual(result.has_dmarc, true);
    assert.strictEqual(result.policy, "none");
    assert.deepStrictEqual(result.rua, ["mailto:dmarc@example.com"]);
    assert.strictEqual(result.pct, null);
  });

  test("parseDMARC should handle missing DMARC record", () => {
    const txtRecords = ["some other record"];
    const result = parseDMARC(txtRecords);
    
    assert.strictEqual(result.has_dmarc, false);
    assert.strictEqual(result.record, null);
    assert.strictEqual(result.policy, null);
    assert.deepStrictEqual(result.rua, []);
    assert.deepStrictEqual(result.ruf, []);
    assert.strictEqual(result.pct, null);
  });

  test("getDomainFromEmail should extract domain correctly", () => {
    assert.strictEqual(getDomainFromEmail("user@example.com"), "example.com");
    assert.strictEqual(getDomainFromEmail("test@subdomain.example.org"), "subdomain.example.org");
    assert.strictEqual(getDomainFromEmail("user+tag@example.co.uk"), "example.co.uk");
  });

  test("getDomainFromEmail should handle invalid emails", () => {
    assert.strictEqual(getDomainFromEmail("invalid-email"), null);
    assert.strictEqual(getDomainFromEmail(""), null);
    assert.strictEqual(getDomainFromEmail(null), null);
    assert.strictEqual(getDomainFromEmail(undefined), null);
  });
});
