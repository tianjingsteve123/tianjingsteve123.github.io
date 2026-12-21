"""Guard the economic and scientific boundaries of the daily visual index."""
from copy import deepcopy
import json
from pathlib import Path
import unittest

from deal_map_data import build_map_data, UNKNOWN

DATA = Path(__file__).resolve().parents[1] / "editorial/digital-biology/deals"


class DealMapDataTests(unittest.TestCase):
    def setUp(self):
        self.latest = json.loads((DATA / "2026-12-21.json").read_text())

    def test_all_archives_keep_their_own_cases_and_source_amounts(self):
        for path in sorted(DATA.glob("*.json")):
            issue = json.loads(path.read_text())
            payload = build_map_data(issue)
            self.assertEqual(payload["edition_date"], issue["date"])
            self.assertEqual([r["id"] for r in payload["cases"]], [r["id"] for r in issue["cases"]])
            for original, mapped in zip(issue["cases"], payload["cases"]):
                self.assertEqual(mapped["amount"], original["amount"])
                self.assertEqual(mapped["event_date"], original["event_date"])
                self.assertEqual(mapped["primary_source"]["url"], original["references"][0][1])
                self.assertEqual(mapped["permalink"], f'/digital-biology/deals/{issue["date"]}/#{original["id"]}')
                self.assertIsInstance(mapped["targets"], list)
                self.assertFalse(any(k in mapped for k in ["valuation", "amount_usd", "buyer", "seller"]))

    def test_unknown_metadata_does_not_create_a_target_or_clinical_stage(self):
        issue = deepcopy(self.latest)
        issue["cases"] = [issue["cases"][0]]
        issue["cases"][0].pop("map")
        issue["cases"][0].pop("course_lens")
        row = build_map_data(issue)["cases"][0]
        self.assertEqual(row["targets"], [])
        self.assertEqual(row["stage"], UNKNOWN)
        self.assertEqual(row["modality"], UNKNOWN)
        self.assertEqual(row["focus"], "unclassified")
        old = json.loads((DATA / "2026-12-17.json").read_text())
        self.assertTrue(all(r["focus"] == "unclassified" for r in build_map_data(old)["cases"]))

    def test_unsafe_references_and_duplicate_or_future_events_are_rejected(self):
        issue = deepcopy(self.latest)
        issue["cases"][0]["references"][0][1] = "javascript:alert(1)"
        with self.assertRaisesRegex(ValueError, "HTTPS"):
            build_map_data(issue)
        issue = deepcopy(self.latest)
        issue["cases"][0]["event_date"] = "2027-01-01"
        with self.assertRaisesRegex(ValueError, "Future"):
            build_map_data(issue)
        issue = deepcopy(self.latest)
        issue["cases"][1]["id"] = issue["cases"][0]["id"]
        with self.assertRaisesRegex(ValueError, "duplicate"):
            build_map_data(issue)

    def test_metadata_cannot_silently_reclassify_published_evidence(self):
        issue = deepcopy(self.latest)
        issue["cases"][0]["map"]["focus"] = "learning"
        with self.assertRaisesRegex(ValueError, "conflicts"):
            build_map_data(issue)
        issue = deepcopy(self.latest)
        issue["cases"][0]["map"]["targets"] = "Invented target string"
        with self.assertRaisesRegex(ValueError, "list"):
            build_map_data(issue)


    def investor_fixture(self):
        """Synthetic links exercise normalization, not the truth of a real investment."""
        issue = deepcopy(self.latest)
        issue["cases"] = [issue["cases"][0]]
        row = issue["cases"][0]
        row["biotech_scope"] = "Synthetic therapeutic-development test case."
        row["references"] = [
            ["Synthetic issuer disclosure", "https://example.com/issuer-disclosure"],
            ["Synthetic investor disclosure", "https://example.com/investor-disclosure"],
        ]
        row["fund_links"] = [
            {"fund_id": "fund-alpha", "entity": "Test Fund Alpha", "role": "Co-led the disclosed financing", "reference_index": 0},
        ]
        catalog = [
            {"id": "fund-alpha", "name": "Test Fund Alpha", "url": "https://example.com/fund-alpha"},
            {"id": "fund-beta", "name": "Test Fund Beta", "url": "https://example.com/fund-beta"},
        ]
        return issue, catalog

    def test_investor_links_require_explicit_biotech_scope(self):
        for missing in [None, "", "   "]:
            with self.subTest(scope=missing):
                issue, catalog = self.investor_fixture()
                if missing is None:
                    issue["cases"][0].pop("biotech_scope")
                else:
                    issue["cases"][0]["biotech_scope"] = missing
                with self.assertRaisesRegex(ValueError, "biotech relevance"):
                    build_map_data(issue, catalog)

    def test_investor_ids_must_be_known_and_not_repeated_within_case(self):
        issue, catalog = self.investor_fixture()
        issue["cases"][0]["fund_links"][0]["fund_id"] = "not-in-this-catalog"
        with self.assertRaisesRegex(ValueError, "Unknown or duplicate"):
            build_map_data(issue, catalog)
        issue, catalog = self.investor_fixture()
        issue["cases"][0]["fund_links"].append(deepcopy(issue["cases"][0]["fund_links"][0]))
        with self.assertRaisesRegex(ValueError, "Unknown or duplicate"):
            build_map_data(issue, catalog)

    def test_investor_roles_must_bind_to_a_valid_existing_reference(self):
        for invalid in [-1, 2, True, "0", None]:
            with self.subTest(reference_index=invalid):
                issue, catalog = self.investor_fixture()
                issue["cases"][0]["fund_links"][0]["reference_index"] = invalid
                with self.assertRaisesRegex(ValueError, "existing case reference"):
                    build_map_data(issue, catalog)
        issue, catalog = self.investor_fixture()
        issue["cases"][0]["references"][0][1] = "https://user:password@example.com/disclosure"
        with self.assertRaisesRegex(ValueError, "HTTPS"):
            build_map_data(issue, catalog)

    def test_multiple_disclosed_investors_preserve_one_case_and_their_sources(self):
        issue, catalog = self.investor_fixture()
        row = issue["cases"][0]
        row["fund_links"].append({"fund_id": "fund-beta", "entity": "Test Fund Beta", "role": "Participated without a disclosed lead role", "reference_index": 1})
        before = deepcopy(issue)
        payload = build_map_data(issue, catalog)
        self.assertEqual(len(payload["cases"]), 1)
        mapped = payload["cases"][0]
        self.assertEqual(mapped["id"], row["id"])
        self.assertEqual(mapped["amount"], row["amount"])
        self.assertEqual([f["fund_id"] for f in mapped["fund_links"]], ["fund-alpha", "fund-beta"])
        self.assertEqual([f["url"] for f in mapped["fund_links"]], [ref[1] for ref in row["references"]])
        self.assertEqual(mapped["fund_links"][1]["role"], "Participated without a disclosed lead role")
        self.assertEqual(issue, before, "Map normalization must not mutate the editorial record")

    def test_concurrent_financing_role_does_not_become_acquirer_or_change_deal_type(self):
        issue = deepcopy(self.latest)
        row = next(row for row in issue["cases"] if row["id"] == "serapha-boundless")
        issue["cases"] = [row]
        role = "Co-led concurrent private financings; not the merger acquirer."
        row["biotech_scope"] = "Genetic medicine for severe alpha-1 antitrypsin deficiency."
        row["fund_links"] = [{"fund_id": "ra-capital", "entity": "RA Capital Management", "role": role, "reference_index": 0}]
        catalog = [{"id": "ra-capital", "name": "RA Capital Management", "url": "https://www.racap.com/"}]
        mapped = build_map_data(issue, catalog)["cases"][0]
        self.assertEqual(mapped["type"], "acquisition")
        self.assertEqual(mapped["parties"], row["parties"])
        self.assertEqual(mapped["fund_links"][0], {"fund_id": "ra-capital", "entity": "RA Capital Management", "role": role, "url": row["references"][0][1]})
        self.assertNotIn("buyer", mapped)
        self.assertNotIn("lead_investor", mapped)


if __name__ == "__main__":
    unittest.main()
