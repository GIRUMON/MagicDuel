import unittest

from perception.pair import Pair, landmarks
from perception.vision import Floor, locate


class PairTests(unittest.TestCase):
    def test_ankle_height_on_shallow_stage(self):
        floor = Floor([[0, 0.7], [1, 0.7], [1, 0.78], [0, 0.78]], 3.2, 0.8)

        def stance(y, knee):
            raw = [-1] * 26 + [140, knee, 160, knee, 140, y, 160, y]
            return landmarks(raw, 640, 480)

        def corrected(body):
            return locate(body, floor, stance=True, compensate=True)

        back = stance(325, 265)
        self.assertIsNone(locate(back, floor, stance=True))
        self.assertIsNotNone(corrected(back))
        self.assertIsNone(corrected(stance(325, -1)))
        self.assertIsNone(corrected(stance(305, 240)))
        self.assertIsNone(corrected(stance(400, 330)))
        self.assertIsNone(corrected(stance(-1, 270)))
        front = stance(378, 305)
        self.assertIsNotNone(corrected(front))
        self.assertEqual(corrected(front), locate(front, floor, stance=True))

    def test_far_edge_stance_uses_visible_knee_height(self):
        floor = Floor(
            [
                [0.1125, 0.55],
                [0.8196428571428571, 0.5595238095238095],
                [0.9535714285714286, 0.6357142857142857],
                [0.010714285714285714, 0.6357142857142857],
            ],
            3.2,
            0.8,
        )
        raw = [-1] * 34
        for index, (x, y) in zip(
            (13, 14, 15, 16),
            ((288, 209), (293, 203), (288, 254), (299, 243)),
        ):
            raw[index * 2 : index * 2 + 2] = (x, y)
        points = landmarks(raw, 640, 480)
        self.assertIsNone(locate(points, floor, stance=True))
        self.assertIsNotNone(locate(points, floor, stance=True, compensate=True))

    def test_recorded_far_edge_people_remain_inside(self):
        """Regression for Pinea CAM recording frames 1751 and 1755."""
        floor = Floor(
            [
                [0.1125, 0.55],
                [0.8196428571428571, 0.5595238095238095],
                [0.9535714285714286, 0.6357142857142857],
                [0.010714285714285714, 0.6357142857142857],
            ],
            3.2,
            0.8,
        )
        raw = [-1] * 34
        for index, (x, y) in zip(
            (13, 14, 15, 16),
            ((278, 209), (273, 203), (278, 254), (273, 243)),
        ):
            raw[index * 2 : index * 2 + 2] = (x, y)
        points = landmarks(raw, 640, 480)
        self.assertIsNone(locate(points, floor, stance=True))
        self.assertIsNotNone(locate(points, floor, stance=True, compensate=True))

    def test_shallow_stage(self):
        # A visible foot crosses the far boundary while the stance stays inside.
        floor = Floor([[0, 0.4], [1, 0.4], [1, 0.6], [0, 0.6]], 3.2, 0.8)
        raw = [-1] * 30 + [80, 180, 160, 230]
        points = landmarks(raw, 640, 480)
        self.assertIsNone(locate(points, floor))
        self.assertIsNotNone(locate(points, floor, stance=True))
        raw[-1] = -1
        self.assertIsNone(locate(landmarks(raw, 640, 480), floor, stance=True))

    def test_rebind_on_opposite_sides(self):
        pair = Pair()
        players = [(0.5, 0.4), (2.7, 0.4)]
        pair.update(0, players, 3.2)
        self.assertEqual(pair.update(0.5, players, 3.2), (0, 1))
        self.assertIsNone(pair.update(1.5, [], 3.2))
        self.assertIsNone(pair.update(2, [(0.5, 0.4), (1.3, 0.4)], 3.2))
        self.assertIsNone(pair.update(3, players, 3.2))
        self.assertEqual(pair.update(3.5, players[::-1], 3.2), (1, 0))

    def test_ankles(self):
        floor = Floor([[0, 0], [1, 0], [1, 1], [0, 1]], 4, 3)
        raw = [-1] * 30 + [80, 240, 240, 240]
        self.assertEqual(locate(landmarks(raw, 640, 480), floor), (1.0, 1.5))
        raw[-1] = -1
        self.assertIsNone(locate(landmarks(raw, 640, 480), floor))

    def test_identity(self):
        left, right, extra = (1, 1), (3, 1), (2, 2)
        pair = Pair()
        self.assertIsNone(pair.update(0, [left, right, extra]))
        self.assertIsNone(pair.update(0.1, [right, left]))
        self.assertEqual(pair.update(0.55, [right, left]), (1, 0))
        self.assertEqual(pair.update(0.6, [left, extra, right]), (0, 2))
        self.assertIsNone(pair.update(0.7, [right]))
        self.assertEqual(pair.update(0.9, [right, left]), (1, 0))
        self.assertIsNone(pair.update(1.0, [right, left, (1.02, 1)]))
        self.assertIsNone(pair.update(2.0, [left, right]))
        self.assertTrue(pair.locked_out)
