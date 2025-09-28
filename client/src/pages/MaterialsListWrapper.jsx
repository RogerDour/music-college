// client/src/pages/MaterialsListWrapper.jsx
// -----------------------------------------------------------------------------
// MaterialsListWrapper
// - Small wrapper page to pull courseId from the URL
// - Passes courseId as a prop into <MaterialsList />
// - Example route: /materials/:courseId
// -----------------------------------------------------------------------------

import { useParams } from "react-router-dom";
import MaterialsList from "./MaterialsList";

export default function MaterialsListWrapper() {
  // Grab the dynamic :courseId from the current route
  const { courseId } = useParams();

  // Render MaterialsList with the extracted ID
  return <MaterialsList courseId={courseId} />;
}
