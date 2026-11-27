from datetime import datetime, timezone

from django.test import SimpleTestCase

from apps.attendance.services import union_minutes


class AttendanceHelperTests(SimpleTestCase):
    def test_overlapping_sessions_are_counted_once(self):
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        self.assertEqual(union_minutes([(base.replace(hour=8), base.replace(hour=10)), (base.replace(hour=9), base.replace(hour=11))]), 180)

    def test_adjacent_intervals_are_merged(self):
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        self.assertEqual(union_minutes([(base, base.replace(hour=9)), (base.replace(hour=9), base.replace(hour=10))]), 600)
