"""
Examples of each rule in srts_rules.py, which double as a check that they still hold. Run with:

    python -m unittest test_srts_rules
"""

import unittest
from datetime import date

import srts_rules as rules


class TestMatching(unittest.TestCase):
    """Rule 1"""

    srts_ids = {"1D - 003", "EO - 007", "3G - 011A", "3G - 011B"}
    split_ids = {"3G - 011"}

    def test_exact_id_is_updated(self):
        self.assertEqual(rules.match_srts_id("1D - 003", self.srts_ids, self.split_ids), ("1D - 003", "exact"))

    def test_mistyped_ids_are_recognized_but_not_updated(self):
        for typed in ("1d-003", "SRTS  ID 1D-003", "1D-3"):
            self.assertEqual(rules.match_srts_id(typed, self.srts_ids, self.split_ids), ("1D - 003", "mistyped"))
        self.assertEqual(rules.match_srts_id("EarlyOut-07", self.srts_ids, self.split_ids), ("EO - 007", "mistyped"))

    def test_id_that_srts_splits_into_lettered_parts(self):
        self.assertEqual(rules.match_srts_id("3G - 011", self.srts_ids, self.split_ids), ("3G - 011", "split"))

    def test_unknown_ids(self):
        self.assertEqual(rules.match_srts_id("9Z - 999", self.srts_ids, self.split_ids), ("9Z - 999", "not_in_srts"))
        self.assertEqual(rules.match_srts_id("unknown", self.srts_ids, self.split_ids), (None, "not_in_srts"))


class TestPhaseAndDate(unittest.TestCase):
    """Rules 2 and 3"""

    def test_srts_moves_a_phase_forward(self):
        self.assertEqual(rules.plan_phase("Complete", "Potential"), (11, None))
        self.assertEqual(rules.plan_phase("In Design", "Potential"), (6, None))

    def test_srts_fills_in_a_blank_phase(self):
        self.assertEqual(rules.plan_phase("Construction", None), (9, None))

    def test_srts_never_moves_a_phase_back(self):
        self.assertEqual(rules.plan_phase("Potential", "Construction"), (None, "moped_phase_ahead"))

    def test_same_phase_is_left_alone(self):
        self.assertEqual(rules.plan_phase("In Design", "Active"), (None, None))

    def test_on_hold_gets_neither_phase_nor_date(self):
        self.assertEqual(
            rules.plan_phase_and_date("Complete", date(2025, 10, 15), "On hold", None, False),
            (None, None, ["moped_on_hold"]),
        )

    def test_complete_srts_date_replaces_moped_date(self):
        self.assertEqual(
            rules.plan_completion_date("Complete", date(2025, 10, 15), date(2025, 10, 23)), (date(2025, 10, 15), None)
        )
        self.assertEqual(rules.plan_completion_date("Complete", date(2025, 10, 15), None), (date(2025, 10, 15), None))
        self.assertEqual(rules.plan_completion_date("Complete", date(2025, 10, 15), date(2025, 10, 15)), (None, None))

    def test_complete_without_a_date(self):
        self.assertEqual(
            rules.plan_completion_date("Complete", None, date(2025, 1, 1)), (None, "srts_complete_no_date")
        )

    def test_no_date_is_written_unless_srts_is_complete(self):
        self.assertEqual(
            rules.plan_completion_date("In Design", date(2025, 1, 1), None), (None, "date_but_not_complete")
        )
        self.assertEqual(rules.plan_completion_date("In Design", None, None), (None, None))

    def test_potentials_copy_of_delivery_work_is_left_alone(self):
        self.assertEqual(
            rules.plan_phase_and_date("Complete", date(2025, 1, 1), "Potential", None, True),
            (None, None, ["potentials_copy_behind"]),
        )


class TestLocationAndDescription(unittest.TestCase):
    """Rules 4 and 5"""

    def test_location_fills_in_a_blank(self):
        self.assertEqual(rules.plan_location("BURNET RD / DORIS DR", None), ("BURNET RD / DORIS DR", None))

    def test_location_keeps_moped_text(self):
        self.assertEqual(rules.plan_location("BURNET RD / DORIS DR", "Burnet at Doris"), (None, "location_differs"))
        self.assertEqual(rules.plan_location("BURNET RD / DORIS DR", "burnet rd /doris dr"), (None, None))

    def test_description_adds_lines_and_keeps_other_text(self):
        description = "Notes from staff\nSRTS Recommendation: Add a crosswalk"
        feature = {"RECOMMENDATION": "Add a high-visibility crosswalk", "SCHOOL_DISTRICT": "AISD", "GIS_ID": 16165.0}
        new, changed, differing = rules.plan_description(description, feature)
        self.assertEqual(
            new,
            "Notes from staff\nSRTS Recommendation: Add a crosswalk\nSRTS School district: AISD\nSRTS GIS ID: 16165",
        )
        self.assertEqual(changed, ["SRTS School district: AISD", "SRTS GIS ID: 16165"])
        self.assertEqual(differing, ["SRTS Recommendation"])

    def test_synced_lines_follow_srts(self):
        new, changed, _ = rules.plan_description("SRTS School district: DVISD", {"SCHOOL_DISTRICT": "AISD"})
        self.assertEqual((new, changed), ("SRTS School district: AISD", ["SRTS School district: AISD"]))


class TestGeometry(unittest.TestCase):
    """Rule 6"""

    def plan(self, **overrides):
        facts = {
            "srts_has_geometry": True,
            "srts_feature_type": "Line",
            "component_geometry_type": "Line",
            "is_on_srts": True,
            "has_signal_or_beacon": False,
            "same_type_twice_in_project": False,
            "has_geometry": True,
            "snap_intersection_id": None,
            "linked_intersection_ids": [],
            "only_linked_to_intersections": False,
            "distance_m": 8,
            "srts_covered_pct": 95,
            "drawn_in_moped_since_migration": False,
        }
        return rules.plan_geometry(**{**facts, **overrides})

    def test_srts_replaces_geometry_more_than_1_m_away(self):
        self.assertEqual(self.plan(), ("srts_shape", []))
        self.assertEqual(self.plan(distance_m=0.5), (None, []))

    def test_intersection_points_link_to_the_street_network(self):
        point = {"srts_feature_type": "Point", "component_geometry_type": "Point"}
        self.assertEqual(self.plan(**point, snap_intersection_id=224544), ("intersection", []))
        already_linked = {"linked_intersection_ids": [224544], "only_linked_to_intersections": True}
        self.assertEqual(self.plan(**point, snap_intersection_id=224544, **already_linked), (None, []))

    def test_replaced_but_flagged(self):
        self.assertEqual(self.plan(srts_covered_pct=37), ("srts_shape", ["geometry_short_line_replaced"]))
        self.assertEqual(
            self.plan(drawn_in_moped_since_migration=True), ("srts_shape", ["geometry_moped_edit_replaced"])
        )

    def test_not_written(self):
        self.assertEqual(self.plan(same_type_twice_in_project=True), (None, ["same_type_twice_in_project"]))
        self.assertEqual(self.plan(srts_has_geometry=False), (None, ["geometry_srts_missing"]))
        self.assertEqual(self.plan(has_signal_or_beacon=True), (None, []))
        self.assertEqual(self.plan(has_signal_or_beacon=True, is_on_srts=False), (None, ["geometry_signal"]))
        self.assertEqual(self.plan(component_geometry_type="Point"), (None, []))
        self.assertEqual(
            self.plan(component_geometry_type="Point", is_on_srts=False), (None, ["geometry_point_vs_line"])
        )


class TestNewComponents(unittest.TestCase):
    """Rule 7"""

    def test_certainty(self):
        def certainty(**facts):
            defaults = {
                "names_school": False,
                "fits_status": False,
                "distance_m": None,
                "is_first_schools_potentials": False,
            }
            return rules.suggestion_certainty(**{**defaults, **facts})

        self.assertEqual(certainty(names_school=True, fits_status=True, distance_m=12), "High")
        self.assertEqual(certainty(names_school=True, fits_status=True, is_first_schools_potentials=True), "High")
        self.assertEqual(certainty(names_school=True), "Medium")
        self.assertEqual(certainty(fits_status=True, distance_m=25), "Medium")
        self.assertEqual(certainty(distance_m=80), "Low")

    def test_names_school(self):
        self.assertTrue(rules.names_school("Anderson HS Phase 1", ["Anderson"]))
        self.assertFalse(rules.names_school("Anderson Mill Rd Sidewalk", ["Anderson"]))


class TestProjectNames(unittest.TestCase):
    """Rule 10"""

    def test_renames(self):
        self.assertEqual(
            rules.new_project_name(1, "Allison Elem. SRTS Unfunded Needs"),
            "Allison Elementary School SRTS Potential Projects",
        )
        self.assertEqual(rules.new_project_name(1, "Lamar Middle Phase 1"), "Lamar Middle School Phase 1")
        self.assertEqual(
            rules.new_project_name(2743, "Murchison Elem. SRTS Unfunded Needs"),
            "Murchison Middle School SRTS Potential Projects",
        )
        self.assertEqual(rules.new_project_description("Unfunded needs for schools"), "Potential Projects for schools")


if __name__ == "__main__":
    unittest.main()
