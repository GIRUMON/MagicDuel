import unittest

from perception.pair import Pair, landmarks
from perception.vision import Floor, locate


class PairTests(unittest.TestCase):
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
