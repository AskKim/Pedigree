/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The "Add Chore" form that opens under the task board — title, due date,
 * category, priority and the optional animal link — in its own file.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Extracted verbatim from `SpeciesDashboardScreen` (IMP-4xx). It is presentational on purpose: the
 * field state still lives in the screen, so opening, cancelling and reopening the form keeps the
 * category and priority a breeder last picked. Every prop name mirrors the variable the JSX used, so
 * the markup is byte-for-byte the panel that used to sit inline.
 */
import { useId, type FormEvent, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { Loader2 } from 'lucide-react';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  type Animal,
  type SpeciesProfile,
  type TaskCategory,
  type TaskPriority,
} from '../../domain/models';

const TASK_FIELD_LABEL_CLASS = 'block text-xs font-medium text-[var(--workspace-muted)] mb-1';

interface NewTaskFormProps {
  speciesProfile: SpeciesProfile;
  activeAnimals: Animal[];
  taskTitle: string;
  err?: [boolean?, Dispatch<SetStateAction<boolean>>?];
  setTaskTitle: Dispatch<SetStateAction<string>>;
  titleInputRef?: RefObject<HTMLInputElement | null>;
  taskCategory: TaskCategory;
  setTaskCategory: Dispatch<SetStateAction<TaskCategory>>;
  taskPriority: TaskPriority;
  setTaskPriority: Dispatch<SetStateAction<TaskPriority>>;
  taskDueIso: string;
  setTaskDueIso: Dispatch<SetStateAction<string>>;
  taskAnimalId: string;
  setTaskAnimalId: Dispatch<SetStateAction<string>>;
  assigneeZone?: string;
  setAssigneeZone?: Dispatch<SetStateAction<string>>;
  zoneSuggestions?: readonly string[];
  submitTask: (event: FormEvent) => void;
  isSubmitting: boolean;
  onCancel: () => void;
}

export function NewTaskForm({
  speciesProfile,
  activeAnimals,
  taskTitle,
  err: [taskTitleError, setTaskTitleError] = [] as [boolean?, Dispatch<SetStateAction<boolean>>?],
  setTaskTitle,
  titleInputRef,
  taskCategory,
  setTaskCategory,
  taskPriority,
  setTaskPriority,
  taskDueIso,
  setTaskDueIso,
  taskAnimalId,
  setTaskAnimalId,
  assigneeZone = '',
  setAssigneeZone,
  zoneSuggestions = [],
  submitTask,
  isSubmitting,
  onCancel,
}: NewTaskFormProps) {
  const zoneInputId = useId();
  const zoneDatalistId = useId();
  return (
                    <form
                      onSubmit={submitTask}
                      className="border-t border-b border-[var(--workspace-border)] py-4 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className={TASK_FIELD_LABEL_CLASS}>
                          Task title
                          <input
                            ref={titleInputRef}
                            required
                            aria-invalid={taskTitleError}
                            aria-describedby={taskTitleError ? 'err' : undefined}
                            onInvalid={() => setTaskTitleError && setTaskTitleError(true)}
                            placeholder={`e.g. Check water line or ${speciesProfile.femaleLabel.toLowerCase()} condition`}
                            value={taskTitle}
                            onChange={(e) => {
                              setTaskTitle(e.target.value);
                              if (setTaskTitleError) setTaskTitleError(false);
                            }}
                            className="block w-full min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
                          />
                        </label>
                        <label className={TASK_FIELD_LABEL_CLASS}>
                          Task due date
                          <input
                            type="date"
                            value={taskDueIso}
                            onChange={(e) => setTaskDueIso(e.target.value)}
                            className="block w-full min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs font-mono"
                          />
                        </label>
                      </div>
                      {taskTitleError && (
                        <p id="err" role="alert">
                          Task title is required.
                        </p>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label className={TASK_FIELD_LABEL_CLASS}>
                          Task category
                          <select
                            value={taskCategory}
                            onChange={(e) => setTaskCategory(e.target.value as TaskCategory)}
                            className="block w-full min-h-11 px-2.5 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
                          >
                            {TASK_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className={TASK_FIELD_LABEL_CLASS}>
                          Task priority
                          <select
                            value={taskPriority}
                            onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                            className="block w-full min-h-11 px-2.5 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
                          >
                            {TASK_PRIORITIES.map((p) => (
                              <option key={p} value={p}>
                                {p} Priority
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className={TASK_FIELD_LABEL_CLASS}>
                          Linked animal
                          <select
                            value={taskAnimalId}
                            onChange={(e) => setTaskAnimalId(e.target.value)}
                            className="block w-full min-h-11 px-2.5 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
                          >
                            <option value="">No linked animal</option>
                            {activeAnimals.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.tattoo})
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      {setAssigneeZone && (
                        <div>
                          <label htmlFor={zoneInputId} className={TASK_FIELD_LABEL_CLASS}>
                            Zone / Person (optional)
                          </label>
                          <input
                            id={zoneInputId}
                            type="text"
                            maxLength={32}
                            list={zoneDatalistId}
                            value={assigneeZone}
                            onChange={(e) => setAssigneeZone(e.target.value)}
                            placeholder="e.g. South Barn, Quarantine Shed, Kids"
                            className="block w-full min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
                          />
                          <datalist id={zoneDatalistId}>
                            {zoneSuggestions.map((zone) => (
                              <option key={zone} value={zone} />
                            ))}
                          </datalist>
                        </div>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => onCancel()}
                          className="min-h-11 px-3 py-1 rounded-lg border border-[var(--workspace-border)] text-xs disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          aria-busy={isSubmitting}
                          className="min-h-11 px-4 py-1 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-65"
                        >
                          {isSubmitting && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          )}
                          {isSubmitting ? 'Saving...' : 'Save Task'}
                        </button>
                      </div>
                    </form>
  );
}
