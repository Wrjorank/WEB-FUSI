import os
import tempfile
import unittest

import random_forest_model


class RandomForestModelTest(unittest.TestCase):
    def test_dataset_has_enough_samples(self) -> None:
        X, y = random_forest_model.generate_dataset(600)
        self.assertEqual(len(y), 600)
        self.assertEqual(X.shape[1], 12)

    def test_training_creates_model_artifacts(self) -> None:
        temp_dir = tempfile.mkdtemp()
        _, accuracy, _ = random_forest_model.train_model(600, output_dir=temp_dir)

        self.assertGreater(accuracy, 0.7)
        self.assertTrue(os.path.exists(os.path.join(temp_dir, "random_forest_model.joblib")))
        self.assertTrue(os.path.exists(os.path.join(temp_dir, "metrics.json")))


if __name__ == "__main__":
    unittest.main()
