from django.test import SimpleTestCase

from apps.tasks.serializers import TaskAssignSerializer, TaskCreateSerializer


class TaskSerializerTests(SimpleTestCase):
    def test_empty_assignee_normalizes_to_unassigned(self):
        serializer = TaskAssignSerializer(data={"assigneeId": ""})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertIsNone(serializer.validated_data["assignee_id"])

    def test_task_date_and_time_fields_parse(self):
        serializer = TaskCreateSerializer(data={"title": " Write report ", "dueDate": "2026-11-26", "dueTime": "09:30"})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["due_date"].isoformat(), "2026-11-26")
        self.assertEqual(serializer.validated_data["due_time"].isoformat(), "09:30:00")
