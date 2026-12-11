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

    def test_an_id_srts_has_on_its_own_is_not_split(self):
        srts_ids, split_ids = {"2K - 020", "2K - 020A", "EO - 015", "EO - 015A"}, {"2K - 020", "EO - 015"}
        self.assertEqual(rules.match_srts_id("2K - 020", srts_ids, split_ids), ("2K - 020", "exact"))
        self.assertEqual(rules.match_srts_id("EarlyOut-15", srts_ids, split_ids), ("EO - 015", "mistyped"))


class TestSplitIds(unittest.TestCase):
    """Rule 1, srts_normalize.py: which lettered parts a component with a split ID stands for"""

    @staticmethod
    def on(component_on_pct, srts_covered_pct):
        return {
            "is_on": component_on_pct >= rules.ON_FEATURE_PCT,
            "component_on_pct": component_on_pct,
            "srts_covered_pct": srts_covered_pct,
        }

    def test_drawn_on_one_part_gets_that_part(self):
        parts = {"4C - 006A": self.on(100, 100), "4C - 006B": self.on(3.1, 0.9)}
        self.assertEqual(rules.plan_split_id(parts), ["4C - 006A"])

    def test_drawn_across_parts_gets_the_main_part_and_a_copy_for_the_rest(self):
        # The 1C - 006 components: mostly on B, and covering all of the short A
        parts = {"1C - 006A": self.on(10.5, 100), "1C - 006B": self.on(93, 100)}
        self.assertEqual(rules.plan_split_id(parts), ["1C - 006B", "1C - 006A"])

    def test_on_no_part_is_left_for_review(self):
        self.assertEqual(rules.plan_split_id({"2A - 014C": self.on(39.4, 40.1), "2A - 014A": None}), [])


class TestLocations(unittest.TestCase):
    """Rule 1: an ID that isn't in SRTS gets a suggestion from the SRTS feature at the same location"""

    def test_same_streets_in_any_order(self):
        self.assertEqual(rules.location_key("Mustang Chase/ Bull Run"), rules.location_key("BULL RUN / MUSTANG CHASE"))
        self.assertEqual(rules.location_key("Tin Cup Dr."), rules.location_key("TIN CUP DR"))
        self.assertNotEqual(rules.location_key("Tin Cup Dr"), rules.location_key("OLSON DR / TIN CUP DR"))
        self.assertIsNone(rules.location_key("  "))


class TestProjectNames(unittest.TestCase):
    """Rule 2"""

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


class TestGeometry(unittest.TestCase):
    """Rule 4"""

    def plan(self, **overrides):
        facts = {
            "srts_has_geometry": True,
            "srts_feature_type": "Line",
            "component_geometry_type": "Line",
            "is_on_srts": True,
            "has_signal_or_beacon": False,
            "same_type_twice_in_project": False,
            "same_type_overlapping": False,
            "has_geometry": True,
            "snap_intersection_id": None,
            "linked_intersection_ids": [],
            "only_linked_to_intersections": False,
            "distance_m": 8,
            "overlaps": True,
            "component_length_m": 100,
            "srts_length_m": 120,
            "srts_covered_pct": 80,
        }
        return rules.plan_geometry(**{**facts, **overrides})

    def test_the_longer_line_is_kept(self):
        self.assertEqual(self.plan(), ("srts_shape", []))
        self.assertEqual(self.plan(component_length_m=150), (None, []))
        self.assertEqual(self.plan(distance_m=0.5), (None, []))

    def test_lines_in_different_places_are_listed(self):
        self.assertEqual(self.plan(overlaps=False, distance_m=300), (None, ["geometry_apart"]))

    def test_a_short_moped_line_is_replaced_and_listed(self):
        self.assertEqual(self.plan(srts_covered_pct=37), ("srts_shape", ["geometry_short_line_replaced"]))

    def test_missing_geometry_is_filled_in(self):
        self.assertEqual(self.plan(has_geometry=False, distance_m=None, overlaps=False), ("srts_shape", []))

    def test_intersection_points_link_to_the_street_network(self):
        point = {"srts_feature_type": "Point", "component_geometry_type": "Point"}
        self.assertEqual(self.plan(**point, snap_intersection_id=224544), ("intersection", []))
        already_linked = {"linked_intersection_ids": [224544], "only_linked_to_intersections": True}
        self.assertEqual(self.plan(**point, snap_intersection_id=224544, **already_linked), (None, []))

    def test_other_points_keep_moped_unless_far(self):
        point = {"srts_feature_type": "Point", "component_geometry_type": "Point"}
        self.assertEqual(self.plan(**point, distance_m=12), (None, []))
        self.assertEqual(self.plan(**point, distance_m=45), (None, ["geometry_apart"]))
        self.assertEqual(self.plan(**point, has_geometry=False, distance_m=None), ("srts_shape", []))

    def test_same_type_twice(self):
        self.assertEqual(self.plan(same_type_twice_in_project=True), (None, ["same_type_twice_in_project"]))
        self.assertEqual(
            self.plan(same_type_twice_in_project=True, same_type_overlapping=True),
            ("srts_shape", ["same_type_overlapping"]),
        )

    def test_not_written(self):
        self.assertEqual(self.plan(srts_has_geometry=False), (None, ["geometry_srts_missing"]))
        self.assertEqual(self.plan(has_signal_or_beacon=True), (None, []))
        self.assertEqual(self.plan(has_signal_or_beacon=True, is_on_srts=False), (None, ["geometry_signal"]))
        self.assertEqual(self.plan(component_geometry_type="Point"), (None, []))
        self.assertEqual(
            self.plan(component_geometry_type="Point", is_on_srts=False), (None, ["geometry_point_vs_line"])
        )

    def test_which_lines_snap_to_street_segments(self):
        self.assertTrue(rules.should_snap_to_segments("Street"))
        self.assertFalse(rules.should_snap_to_segments("Sidewalk"))
        self.assertFalse(rules.should_snap_to_segments("Trail"))


class TestPhaseAndDate(unittest.TestCase):
    """Rules 5 and 6"""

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
            rules.plan_phase_and_date("Complete", date(2025, 10, 15), "On hold", None),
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

    def test_potentials_copy_of_delivery_work_is_updated(self):
        self.assertEqual(
            rules.plan_phase_and_date("Complete", date(2025, 1, 1), "Potential", None),
            (11, date(2025, 1, 1), []),
        )


class TestLocationAndDescription(unittest.TestCase):
    """Rules 7 and 8"""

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

    def test_blank_lines_from_the_2023_import_are_filled(self):
        new, changed, differing = rules.plan_description(
            "SRTS Recommendation: \nSRTS Issue: ", {"RECOMMENDATION": "Add a crosswalk"}
        )
        self.assertEqual(new, "SRTS Recommendation: Add a crosswalk\nSRTS Issue: ")
        self.assertEqual((changed, differing), (["SRTS Recommendation: Add a crosswalk"], []))

    def test_differences_that_dont_matter(self):
        def differing(description, feature):
            return rules.plan_description(description, feature)[2]

        # The 2023 import's end marks, and more Moped text after SRTS's
        self.assertEqual(differing("SRTS Recommendation: Add a crosswalk +", {"RECOMMENDATION": "Add a crosswalk"}), [])
        self.assertEqual(differing("SRTS Recommendation: Add a crosswalk ~", {"RECOMMENDATION": "Add a crosswalk"}), [])
        self.assertEqual(
            differing("SRTS Recommendation: Add a crosswalk + signs", {"RECOMMENDATION": "Add a crosswalk"}), []
        )
        # Schools in another order
        self.assertEqual(
            differing(
                "SRTS Schools within half mile: GARCIA, BARBARA JORDAN",
                {"SCHOOLS_WITHIN_HALF_MILE": "BARBARA JORDAN, GARCIA"},
            ),
            [],
        )
        # SRTS has more than Moped, so it's still listed
        self.assertEqual(
            differing("SRTS Recommendation: Add a crosswalk +", {"RECOMMENDATION": "Add a crosswalk and a beacon"}),
            ["SRTS Recommendation"],
        )

    def test_synced_lines_follow_srts(self):
        new, changed, _ = rules.plan_description("SRTS School district: DVISD", {"SCHOOL_DISTRICT": "AISD"})
        self.assertEqual((new, changed), ("SRTS School district: AISD", ["SRTS School district: AISD"]))


class TestNewComponents(unittest.TestCase):
    """Rule 9"""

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


if __name__ == "__main__":
    unittest.main()
