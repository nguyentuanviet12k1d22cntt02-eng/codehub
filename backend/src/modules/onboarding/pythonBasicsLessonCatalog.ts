/** Compatibility façade: the Python Basics pilot is now one entry of the lesson catalog registry. */
import { CatalogLesson, LessonCatalog, loadLessonCatalog } from './lessonCatalog';

export type PilotLesson = CatalogLesson;
export type PilotCatalog = LessonCatalog;

export function loadPythonBasicsPilotCatalog(): Promise<PilotCatalog> {
  return loadLessonCatalog('PYTHON', 'GOAL_PY_BASICS');
}
