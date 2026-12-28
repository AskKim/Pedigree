/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The task list: every chore for the species in one place, overdue first, with
 * add, tick off and delete, and a link back to the animal a chore belongs to.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Tasks screen (`src/components/TasksScreen.tsx`), mounted by `src/components/routes/tasks.tsx` as
 * the `tasks` route.
 *
 * Tasks were a hub block and a home-screen alert with no screen and no module id. The `tasks` module
 * needed a surface of its own — like genetics, an id with no route hides nothing — so this screen is
 * that surface: the hub block and this route are what the switch removes.
 *
 * It owns no records: the list is `activeData.tasks`, and every write goes through the store actions
 * the hub block already uses (`saveTask`, `toggleTaskCompleted`, `deleteTask`). The add form is the
 * shared `NewTaskForm` the hub opens, with its field state held here so cancelling and reopening
 * keeps the last category and priority.
 */

import { CheckCircle2, Circle, Edit3, ListChecks, Trash2 } from 'lucide-react';
import { BackControl } from './BackControl';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveSpeciesData } from '../hooks/workspaceStore/storeFacades';
import { countOpenTasks, formatReadableDate, isTaskOpen, linkedAnimalStatusLabel, todayDateIso, type TaskCategory, type TaskPriority, type WorkspaceSettings, type WorkspaceTask } from '../domain/models';
import { selectOutdatedTasks } from '../domain/taskMaster';
import { addLocalIsoDays, canSnoozeTask, listOverdueTasks } from '../domain/taskSnooze';
import { BreedingTickSheetPrintButton } from './breeding/BreedingTickSheetPrintButton';
import { TasksPrintButton } from './tasks/TasksPrintButton';
import { NewTaskForm } from './speciesDashboard/NewTaskForm';
import { SaveFailureNotice } from './SaveFailureNotice';
import { ActionNotice } from './ActionNotice';
import { useConnectivityStatus } from '../app/ports/storageProtection';
import { useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { useVirtualWindow } from '@utils/useVirtualWindow';
import { useActionNotice } from '@utils/useActionNotice';
import { localSaveNotice } from '../app/localSaveNotice';
import { isAppRouteEnabled } from '../app/ModuleHider';
import {
  SEASONAL_TASK_PACKS,
  planSeasonalPackTasks,
  type SeasonalPackId,
} from '../domain/seasonalTaskPacks';
import {
  collectDistinctZones,
  filterTasksByZone,
  normalizeTaskZone,
  TASK_ZONE_ALL,
  TASK_ZONE_UNASSIGNED,
} from '../domain/taskZoneFilter';

type TaskFilter = 'open' | 'done' | 'all';

interface TasksScreenProps {
  activeData: ActiveSpeciesData;
  /** The workspace settings: the print sheet header reads the keeper's workspace name. */
  settings: WorkspaceSettings;
  onBackToHub: () => void;
  onOpenAnimal: (animalId: string) => void;
  onSaveTask: (
    draft: Omit<WorkspaceTask, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<boolean>;
  onToggleTaskCompleted: (task: WorkspaceTask) => Promise<boolean> | boolean | void;
  onDeleteTask: (taskId: string) => Promise<void> | void;
  /** Deletes many chores in one store write; when absent the screen deletes them one by one. */
  onDeleteTasks?: (taskIds: string[]) => Promise<boolean | void> | void;
}

const TIDY_REMINDER_TITLE = 'Tidy app data';

function isTidyReminderTask(task: WorkspaceTask): boolean {
  return task.title.trim().toLowerCase() === TIDY_REMINDER_TITLE.toLowerCase();
}

/** Pure `YYYY-MM-DD` month add, clamped to the last day of the target month. */
function addFourCalendarMonths(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const total = year * 12 + monthIndex + 4;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth + 1, 0)).getUTCDate();
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth + 1).padStart(2, '0')}-${String(
    Math.min(day, lastDay)
  ).padStart(2, '0')}`;
}

const FILTERS: ReadonlyArray<{ id: TaskFilter; label: string }> = [
  { id: 'open', label: 'Open' },
  { id: 'done', label: 'Done' },
  { id: 'all', label: 'All' },
];

function dueTone(task: WorkspaceTask, todayIso: string): string {
  if (task.completed) return 'text-[var(--workspace-muted)]';
  if (!task.dueDateIso) return 'text-[var(--workspace-muted)]';
  if (task.dueDateIso < todayIso) return 'text-[var(--workspace-danger)] font-semibold';
  if (task.dueDateIso === todayIso) return 'text-[var(--workspace-sage)] font-semibold';
  return 'text-[var(--workspace-muted)]';
}

function dueLabel(task: WorkspaceTask, todayIso: string): string {
  if (!task.dueDateIso) return 'No due date';
  const date = formatReadableDate(task.dueDateIso);
  if (task.completed) return `Due ${date}`;
  if (task.dueDateIso < todayIso) return `Overdue: ${date}`;
  if (task.dueDateIso === todayIso) return `Today: ${date}`;
  return `Due ${date}`;
}

function statusWordFor(task: WorkspaceTask, todayIso: string): string {
  if (task.completed) return 'Completed';
  if (!task.dueDateIso) return '';
  if (task.dueDateIso < todayIso) return 'Overdue';
  if (task.dueDateIso === todayIso) return 'Today';
  return '';
}

/**
 * Phone only: after Save Task, bring the app's top status banner below the sticky header. On a
 * phone the form sits far below the banner, so closing it would leave the confirmation above the
 * viewport. Leave desktop scroll alone.
 */
function bringSavedTaskBannerIntoView(title: string): void {
  if (typeof window === 'undefined' || window.innerWidth >= 768) return;
  const scrollTaskBannerIntoView = () => {
    const banner = Array.from(document.querySelectorAll<HTMLElement>('[role="status"]')).find(
      (node) => node.textContent?.includes(`Task ${title} saved.`)
    );
    if (!banner) return;
    const header = document.querySelector<HTMLElement>('header.sticky');
    const offset = (header?.getBoundingClientRect().height ?? 0) + 8;
    const top = Math.max(0, banner.getBoundingClientRect().top + window.scrollY - offset);
    window.scrollTo({ top, left: 0, behavior: 'auto' });
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(scrollTaskBannerIntoView));
  } else {
    scrollTaskBannerIntoView();
  }
}

export function TasksScreen({
  activeData,
  settings,
  onBackToHub,
  onOpenAnimal,
  onSaveTask,
  onToggleTaskCompleted,
  onDeleteTask,
  onDeleteTasks,
}: TasksScreenProps) {
  const { speciesProfile, tasks, activeAnimals, breedings, herdById } = activeData;
  // Subscribe so a load-time clock check that sets the skew refreshes today's date.
  useConnectivityStatus();
  const todayIso = todayDateIso();
  const [filter, setFilter] = useState<TaskFilter>('open');
  const [heldDoneTasks, setHeldDoneTasks] = useState<Record<string, WorkspaceTask>>({});
  const [releasedDoneTaskIds, setReleasedDoneTaskIds] = useState<Set<string>>(new Set());
  const [noticeTaskId, setNoticeTaskId] = useState<string | null>(null);
  const heldDoneTasksRef = useRef(heldDoneTasks);
  heldDoneTasksRef.current = heldDoneTasks;
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const actionNotice = useActionNotice({
    paused: busyTaskId !== null && busyTaskId === noticeTaskId,
  });
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const deleteTriggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const editTriggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const addTaskButtonRef = useRef<HTMLButtonElement | null>(null);
  const taskTitleInputRef = useRef<HTMLInputElement | null>(null);
  const returnFocusAfterFormRef = useRef<
    { kind: 'edit'; taskId: string } | { kind: 'add' } | null
  >(null);
  const keepDeleteButtonRef = useRef<HTMLButtonElement | null>(null);
  const taskListRef = useRef<HTMLElement | null>(null);
  const returnFocusTaskIdRef = useRef<string | null>(null);

  // Deleting swaps the row's Delete button for its inline confirmation: keep focus inside the
  // confirmation while it is open, and return it to the Delete button when the keeper backs out.
  useEffect(() => {
    if (pendingDeleteId) {
      keepDeleteButtonRef.current?.focus();
      return;
    }
    const returnToTaskId = returnFocusTaskIdRef.current;
    if (returnToTaskId) {
      returnFocusTaskIdRef.current = null;
      deleteTriggerRefs.current.get(returnToTaskId)?.focus();
    }
  }, [pendingDeleteId]);
  const [showForm, setShowForm] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  // An opened edit form sits above the list, so scrollTaskBannerIntoView focus into its first field; when the form
  // closes, put focus back on the button that opened it (the row Edit or Add Task).
  useEffect(() => {
    if (showForm && editingTaskId) taskTitleInputRef.current?.focus();
  }, [showForm, editingTaskId]);
  useEffect(() => {
    if (showForm) return;
    const target = returnFocusAfterFormRef.current;
    if (!target) return;
    returnFocusAfterFormRef.current = null;
    if (target.kind === 'edit') editTriggerRefs.current.get(target.taskId)?.focus();
    else addTaskButtonRef.current?.focus();
  }, [showForm]);
  // A ref-based lock, so a same-frame double tap cannot add the same chore twice.
  const submitLock = useAsyncSubmitLock();
  const isSubmitting = submitLock.isSubmitting;
  const [taskTitle, setTaskTitle] = useState('');
  const [taskTitleError, setTaskTitleError] = useState(false);
  const [taskCategory, setTaskCategory] = useState<TaskCategory>('Care');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('Normal');
  const [taskDueIso, setTaskDueIso] = useState(todayIso);
  const lastDefaultTaskDueRef = useRef(todayIso);
  useEffect(() => {
    const previousDefault = lastDefaultTaskDueRef.current;
    lastDefaultTaskDueRef.current = todayIso;
    // Move the default to the corrected today, but leave a date the keeper already changed alone.
    if (previousDefault !== todayIso) {
      setTaskDueIso((current) => (current === previousDefault ? todayIso : current));
    }
  }, [todayIso]);
  const [taskAnimalId, setTaskAnimalId] = useState('');
  const [taskZone, setTaskZone] = useState('');
  const [zoneFilter, setZoneFilter] = useState<string>(TASK_ZONE_ALL);

  const distinctZones = useMemo(() => collectDistinctZones(tasks), [tasks]);
  const hasUnassignedTasks = useMemo(
    () => tasks.some((task) => !normalizeTaskZone(task.assigneeZone)),
    [tasks]
  );

  useEffect(() => {
    setZoneFilter(TASK_ZONE_ALL);
  }, [speciesProfile.name]);

  useEffect(() => {
    if (distinctZones.length === 0) {
      if (zoneFilter !== TASK_ZONE_ALL) setZoneFilter(TASK_ZONE_ALL);
      return;
    }
    if (zoneFilter === TASK_ZONE_ALL) return;
    if (zoneFilter === TASK_ZONE_UNASSIGNED) {
      if (!hasUnassignedTasks) setZoneFilter(TASK_ZONE_ALL);
      return;
    }
    const stillExists = distinctZones.some(
      (zone) => zone.toLowerCase() === zoneFilter.toLowerCase()
    );
    if (!stillExists) setZoneFilter(TASK_ZONE_ALL);
  }, [distinctZones, hasUnassignedTasks, zoneFilter]);

  const sorted = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return (a.dueDateIso || '9999-12-31').localeCompare(b.dueDateIso || '9999-12-31');
      }),
    [tasks]
  );
  const openCount = countOpenTasks(sorted);
  const doneCount = sorted.length - openCount;
  const [clearOverdueConfirmOpen, setClearOverdueConfirmOpen] = useState(false);
  const [clearOverdueBusy, setClearOverdueBusy] = useState(false);
  const [clearOverdueMessage, setClearOverdueMessage] = useState('');
  const [seasonalMenuOpen, setSeasonalMenuOpen] = useState(false);
  const [selectedPackId, setSelectedPackId] = useState<SeasonalPackId | null>(null);
  const [seasonalBusy, setSeasonalBusy] = useState(false);
  const [seasonalMessage, setSeasonalMessage] = useState('');
  const seasonalBusyRef = useRef(false);
  const seasonalCancelRef = useRef<HTMLButtonElement | null>(null);
  const seasonalTriggerRef = useRef<HTMLButtonElement | null>(null);
  const showsEnabled = isAppRouteEnabled('shows');
  const visibleSeasonalPacks = useMemo(
    () =>
      SEASONAL_TASK_PACKS.filter((pack) => pack.id !== 'show-season' || showsEnabled),
    [showsEnabled]
  );
  const selectedSeasonalPack = useMemo(
    () => visibleSeasonalPacks.find((pack) => pack.id === selectedPackId) ?? null,
    [visibleSeasonalPacks, selectedPackId]
  );
  const seasonalPlan = useMemo(() => {
    if (!selectedSeasonalPack) return null;
    return planSeasonalPackTasks(
      selectedSeasonalPack.id,
      tasks,
      speciesProfile.name,
      todayIso
    );
  }, [selectedSeasonalPack, tasks, speciesProfile.name, todayIso]);

  useEffect(() => {
    if (!selectedSeasonalPack) return;
    seasonalCancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (seasonalBusyRef.current) return;
        event.preventDefault();
        setSelectedPackId(null);
        seasonalTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSeasonalPack]);

  const confirmAddSeasonalPack = async () => {
    if (!selectedSeasonalPack || !seasonalPlan || seasonalPlan.toCreate.length === 0) return;
    if (seasonalBusyRef.current) return;
    seasonalBusyRef.current = true;
    setSeasonalBusy(true);
    setSeasonalMessage('');
    let okCount = 0;
    const total = seasonalPlan.toCreate.length;
    try {
      for (const item of seasonalPlan.toCreate) {
        try {
          const ok = await onSaveTask({
            species: item.species,
            title: item.title,
            category: item.category,
            priority: item.priority,
            dueDateIso: item.dueDateIso,
            linkedAnimalId: '',
            linkedAnimalName: '',
            linkedBreedingId: '',
            completed: false,
          });
          if (ok) okCount += 1;
        } catch {
          // Count as failed below; keep trying remaining items.
        }
      }
      const failedCount = total - okCount;
      if (failedCount === 0) {
        const msg = `Added ${okCount} ${okCount === 1 ? 'task' : 'tasks'} from ${selectedSeasonalPack.label}.`;
        setSeasonalMessage(msg);
        actionNotice.showSuccess(localSaveNotice(msg));
        setSelectedPackId(null);
        requestAnimationFrame(() => seasonalTriggerRef.current?.focus());
      } else {
        const msg = `Added ${okCount} of ${total} tasks — ${failedCount} failed to save.`;
        setSeasonalMessage(msg);
        actionNotice.showError(msg);
      }
    } finally {
      seasonalBusyRef.current = false;
      setSeasonalBusy(false);
    }
  };
  const [pushOverdueConfirmOpen, setPushOverdueConfirmOpen] = useState(false);
  const [pushOverdueBusy, setPushOverdueBusy] = useState(false);
  const [pushOverdueMessage, setPushOverdueMessage] = useState('');
  const pushOverdueCancelRef = useRef<HTMLButtonElement | null>(null);
  const pushOverdueTriggerRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusToPushTriggerRef = useRef(false);
  const outdatedTasks = useMemo(() => selectOutdatedTasks(tasks, todayIso), [tasks, todayIso]);
  const snoozableOverdueTasks = useMemo(
    () => listOverdueTasks(tasks, todayIso),
    [tasks, todayIso]
  );
  const tomorrowIso = useMemo(() => addLocalIsoDays(todayIso, 1), [todayIso]);
  const tomorrowReadable = tomorrowIso ? formatReadableDate(tomorrowIso) : '';
  const outdatedLabel = `${outdatedTasks.length} overdue ${outdatedTasks.length === 1 ? 'task' : 'tasks'}`;
  useEffect(() => {
    if (pushOverdueConfirmOpen && snoozableOverdueTasks.length < 2) {
      setPushOverdueConfirmOpen(false);
    }
  }, [pushOverdueConfirmOpen, snoozableOverdueTasks.length]);
  useEffect(() => {
    if (!pushOverdueConfirmOpen) {
      if (returnFocusToPushTriggerRef.current) {
        returnFocusToPushTriggerRef.current = false;
        pushOverdueTriggerRef.current?.focus();
      }
      return;
    }
    pushOverdueCancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        returnFocusToPushTriggerRef.current = true;
        setPushOverdueConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pushOverdueConfirmOpen]);
  const toTaskDraftWithDue = (task: WorkspaceTask, dueDateIso: string) => {
    const assigneeZone = normalizeTaskZone(task.assigneeZone);
    return {
      id: task.id,
      species: task.species,
      title: task.title,
      category: task.category,
      priority: task.priority,
      ...(task.startDateIso !== undefined ? { startDateIso: task.startDateIso } : {}),
      dueDateIso,
      linkedAnimalId: task.linkedAnimalId,
      linkedAnimalName: task.linkedAnimalName,
      linkedBreedingId: task.linkedBreedingId,
      ...(assigneeZone ? { assigneeZone } : {}),
      completed: task.completed,
    };
  };
  const snoozeTask = async (task: WorkspaceTask, days: number) => {
    if (busyTaskId !== null) return;
    const nextDue = addLocalIsoDays(todayIso, days);
    if (!nextDue) return;
    setBusyTaskId(task.id);
    setNoticeTaskId(task.id);
    setPushOverdueMessage('');
    try {
      const ok = await onSaveTask(toTaskDraftWithDue(task, nextDue));
      if (ok) {
        const readable = formatReadableDate(nextDue);
        actionNotice.showSuccess(localSaveNotice(`Moved ${task.title} to ${readable}.`));
        setPushOverdueMessage(`Moved ${task.title} to ${readable}.`);
      } else {
        actionNotice.showError(`Could not move ${task.title}. Try again.`);
      }
    } catch {
      actionNotice.showError(`Could not move ${task.title}. Try again.`);
    } finally {
      setBusyTaskId(null);
    }
  };
  const pushAllOverdueToTomorrow = async () => {
    if (!tomorrowIso || snoozableOverdueTasks.length < 2 || pushOverdueBusy) return;
    setPushOverdueBusy(true);
    setPushOverdueMessage('');
    const targets = [...snoozableOverdueTasks];
    let moved = 0;
    try {
      for (const task of targets) {
        const ok = await onSaveTask(toTaskDraftWithDue(task, tomorrowIso));
        if (!ok) {
          setPushOverdueMessage(
            `Moved ${moved} of ${targets.length} tasks to ${tomorrowReadable}. Some could not be updated.`
          );
          return;
        }
        moved += 1;
      }
      setPushOverdueMessage(`Moved ${moved} tasks to ${tomorrowReadable}.`);
    } catch {
      setPushOverdueMessage(
        `Moved ${moved} of ${targets.length} tasks. Could not update the remaining tasks.`
      );
    } finally {
      setPushOverdueBusy(false);
      setPushOverdueConfirmOpen(false);
    }
  };
  const clearOverdueTasks = async () => {
    if (outdatedTasks.length === 0 || clearOverdueBusy) return;
    setClearOverdueBusy(true);
    setClearOverdueMessage('');
    const label = outdatedLabel;
    try {
      if (onDeleteTasks) {
        const deleted = await onDeleteTasks(outdatedTasks.map((task) => task.id));
        if (deleted === false) throw new Error('bulk delete failed');
      } else {
        // Hosts without the batch delete: wait for each delete before the next, because the store
        // reloads after each one.
        for (const task of outdatedTasks) await onDeleteTask(task.id);
      }
      setClearOverdueMessage(`Cleared ${label}.`);
    } catch {
      // The message below is this button's own failure report; no store notice is duplicated here.
      setClearOverdueMessage('Could not clear all overdue tasks. Try again.');
    } finally {
      setClearOverdueBusy(false);
      setClearOverdueConfirmOpen(false);
    }
  };
  const displayTasks = useMemo(() => {
    const held = Object.values(heldDoneTasks);
    if (filter !== 'open') return sorted;
    const openSorted = sorted.filter((task) => !releasedDoneTaskIds.has(task.id));
    if (held.length === 0) return openSorted;
    const sortedIds = new Set(openSorted.map((task) => task.id));
    return [...openSorted, ...held.filter((task) => !sortedIds.has(task.id))];
  }, [sorted, heldDoneTasks, releasedDoneTaskIds, filter]);
  const statusVisible = displayTasks.filter((task) => {
    if (filter === 'all') return true;
    if (filter === 'done') return !isTaskOpen(task);
    return isTaskOpen(task) || Boolean(heldDoneTasks[task.id]);
  });
  const visible = useMemo(
    () => filterTasksByZone(statusVisible, zoneFilter),
    [statusVisible, zoneFilter]
  );
  // BIG-HERD-1: a 200-animal herd carries hundreds of chores, so draw only the rows in view
  // against the page scroll instead of every row at once. Filter changes reset the window to the
  // top; each row's measured height keeps long wrapped titles from overlapping their neighbours.
  const tasksVirtual = useVirtualWindow({
    itemCount: visible.length,
    estimateSize: 92,
    overscan: 6,
    initialFallbackCount: 20,
    resetKey: `${speciesProfile.name}::${filter}::${zoneFilter}`,
    scrollTarget: 'window',
  });
  const windowedTasks = useMemo(
    () =>
      visible.length > 0 &&
      tasksVirtual.windowRange.endIndex >= tasksVirtual.windowRange.startIndex
        ? visible.slice(
            tasksVirtual.windowRange.startIndex,
            tasksVirtual.windowRange.endIndex + 1
          )
        : [],
    [visible, tasksVirtual.windowRange.startIndex, tasksVirtual.windowRange.endIndex]
  );

  // A filter change re-sorts the list: the held row may leave now.
  useEffect(() => {
    const heldIds = Object.keys(heldDoneTasksRef.current);
    if (heldIds.length > 0) {
      setReleasedDoneTaskIds((prev) => {
        const next = new Set(prev);
        heldIds.forEach((id) => next.add(id));
        return next;
      });
    }
    setHeldDoneTasks({});
    setNoticeTaskId(null);
    actionNotice.dismiss();
  }, [filter, actionNotice.dismiss]);
  // The row stays until its confirmation has been seen (or dismissed).
  useEffect(() => {
    if (actionNotice.notice || !noticeTaskId) return;
    setHeldDoneTasks((prev) => {
      if (!(noticeTaskId in prev)) return prev;
      const next = { ...prev };
      delete next[noticeTaskId];
      return next;
    });
    setReleasedDoneTaskIds((prev) => {
      if (prev.has(noticeTaskId)) return prev;
      const next = new Set(prev);
      next.add(noticeTaskId);
      return next;
    });
    setNoticeTaskId(null);
  }, [actionNotice.notice, noticeTaskId]);
  const linkedStatusFor = (task: WorkspaceTask) =>
    linkedAnimalStatusLabel(task.linkedAnimalId ? herdById.get(task.linkedAnimalId) : undefined);
  const inactiveLinkedOpenCount = sorted.filter(
    (task) => isTaskOpen(task) && Boolean(linkedStatusFor(task))
  ).length;
  const baseFilterLabel = FILTERS.find((entry) => entry.id === filter)?.label ?? '';
  const canonicalZoneLabel =
    distinctZones.find((zone) => zone.toLowerCase() === zoneFilter.toLowerCase()) ?? zoneFilter;
  const filterLabel =
    zoneFilter === TASK_ZONE_ALL
      ? baseFilterLabel
      : zoneFilter === TASK_ZONE_UNASSIGNED
        ? `${baseFilterLabel} · Zone: Unassigned`
        : `${baseFilterLabel} · Zone: ${canonicalZoneLabel}`;
  // The paper copy keeps the rows the screen shows, with any ticked row still held for its Undo.
  const printableTasks = visible.map((task) => heldDoneTasks[task.id] ?? task);

  const toggleTask = async (task: WorkspaceTask) => {
    const wasDone = task.completed;
    setBusyTaskId(task.id);
    try {
      const res = await onToggleTaskCompleted(task);
      if (res === false) {
        setNoticeTaskId(task.id);
        actionNotice.showError(
          `Could not ${wasDone ? 'reopen' : 'mark'} "${task.title}"${wasDone ? '' : ' done'}; it was not saved, so try again.`
        );
        return;
      }
      if (wasDone) {
        setHeldDoneTasks((prev) => {
          const next = { ...prev };
          delete next[task.id];
          return next;
        });
        setReleasedDoneTaskIds((prev) => {
          if (!prev.has(task.id)) return prev;
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
        setNoticeTaskId(null);
        actionNotice.dismiss();
        return;
      }
      setReleasedDoneTaskIds((prev) => {
        if (!prev.has(task.id)) return prev;
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
      setHeldDoneTasks((prev) => ({
        ...prev,
        [task.id]: { ...task, completed: true },
      }));
      setNoticeTaskId(task.id);
      actionNotice.showSuccess(localSaveNotice(`Done: ${task.title}.`));
      // The tidy reminder is a repeating chore: finishing it schedules the next one four months
      // out. It never runs the tidy itself, so nothing is deleted without the keeper's agreement.
      // The rule lives in `src/domain/workspaceTidy.ts`; this tiny repeat is kept inline so the
      // Tasks chunk does not share a new chunk with the hub's Tidy panel (chunk budget).
      if (isTidyReminderTask(task)) {
        const species = speciesProfile.name;
        const hasOpen = tasks.some(
          (row) =>
            row.id !== task.id &&
            !row.completed &&
            isTidyReminderTask(row) &&
            row.species.trim().toLowerCase() === species.trim().toLowerCase()
        );
        if (!hasOpen) {
          void onSaveTask({
            species,
            title: TIDY_REMINDER_TITLE,
            category: 'Care',
            priority: 'Normal',
            startDateIso: '',
            dueDateIso: addFourCalendarMonths(todayIso),
            linkedAnimalId: '',
            linkedAnimalName: '',
            linkedBreedingId: '',
            completed: false,
          });
        }
      }
    } catch {
      // The store action reports its own persistence failure; this local notice names the row.
      setNoticeTaskId(task.id);
      actionNotice.showError(
        `Could not ${wasDone ? 'reopen' : 'mark'} "${task.title}"${wasDone ? '' : ' done'}; it was not saved, so try again.`
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const editingTask = editingTaskId
    ? tasks.find((task) => task.id === editingTaskId)
    : undefined;
  const formAnimals = useMemo(() => {
    const linkedId = editingTask?.linkedAnimalId;
    if (!linkedId || activeAnimals.some((animal) => animal.id === linkedId)) {
      return activeAnimals;
    }
    const linked = herdById.get(linkedId);
    return linked ? [...activeAnimals, linked] : activeAnimals;
  }, [activeAnimals, editingTask, herdById]);

  const closeTaskForm = () => {
    returnFocusAfterFormRef.current = editingTaskId
      ? { kind: 'edit', taskId: editingTaskId }
      : { kind: 'add' };
    setTaskTitleError(false);
    setEditingTaskId(null);
    setShowForm(false);
  };

  const startEditTask = (task: WorkspaceTask) => {
    setPendingDeleteId(null);
    setTaskTitleError(false);
    setEditingTaskId(task.id);
    setTaskTitle(task.title);
    setTaskCategory(task.category);
    setTaskPriority(task.priority);
    setTaskDueIso(task.dueDateIso || '');
    setTaskAnimalId(task.linkedAnimalId || '');
    setTaskZone(normalizeTaskZone(task.assigneeZone) ?? '');
    setShowForm(true);
  };

  const submitTaskForm = (event: React.FormEvent) => {
    event.preventDefault();
    const title = taskTitle.trim();
    if (!title) {
      setTaskTitleError(true);
      return;
    }
    const normalizedZone = normalizeTaskZone(taskZone);
    void submitLock.runLocked(async () => {
      const linked = taskAnimalId
        ? activeAnimals.find((animal) => animal.id === taskAnimalId) ?? herdById.get(taskAnimalId)
        : undefined;
      const saved = await onSaveTask(
        editingTask
          ? {
              id: editingTask.id,
              species: editingTask.species,
              title,
              category: taskCategory,
              priority: taskPriority,
              ...(editingTask.startDateIso !== undefined
                ? { startDateIso: editingTask.startDateIso }
                : {}),
              dueDateIso: taskDueIso,
              linkedAnimalId: linked?.id || '',
              linkedAnimalName: linked?.name || '',
              linkedBreedingId: editingTask.linkedBreedingId,
              assigneeZone: normalizedZone,
              completed: editingTask.completed,
            }
          : {
              species: speciesProfile.name,
              title,
              category: taskCategory,
              priority: taskPriority,
              dueDateIso: taskDueIso,
              linkedAnimalId: linked?.id || '',
              linkedAnimalName: linked?.name || '',
              linkedBreedingId: '',
              ...(normalizedZone ? { assigneeZone: normalizedZone } : {}),
              completed: false,
            }
      );
      if (saved !== false) {
        if (!editingTask) {
          setTaskTitle('');
          setTaskAnimalId('');
          setTaskZone('');
          setTaskDueIso(todayDateIso());
        }
        closeTaskForm();
        bringSavedTaskBannerIntoView(title);
      }
    });
  };

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <BackControl place={`${speciesProfile.name} Hub`} onBack={onBackToHub} />
        <div className="min-w-0">
          <h1
            id="page-title"
            className="font-display text-2xl font-semibold text-[var(--workspace-ink)] inline-flex items-center gap-2"
          >
            <ListChecks className="w-5 h-5 text-[var(--workspace-sage)]" aria-hidden="true" />
            Tasks — {speciesProfile.name}
          </h1>
          <p className="text-xs text-[var(--workspace-muted)]">
            {openCount} open · {doneCount} done. Overdue tasks first; tick one off or link it to an
            animal.
          </p>
        </div>
      </header>

      {inactiveLinkedOpenCount > 0 && (
        <p className="text-[11px] text-[var(--workspace-muted)]">
          {inactiveLinkedOpenCount === 1
            ? '1 open task belongs to a sold or archived animal. It stays listed; close or delete it here.'
            : `${inactiveLinkedOpenCount} open tasks belong to sold or archived animals. They stay listed; close or delete them here.`}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={filter === entry.id}
            onClick={() => setFilter(entry.id)}
            className={`min-h-11 min-w-11 px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center ${
              filter === entry.id
                ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] hover:bg-[var(--workspace-subtle)]'
            }`}
          >
            {entry.label}
          </button>
        ))}
        <BreedingTickSheetPrintButton
          breedings={breedings}
          speciesName={speciesProfile.name}
          settings={settings}
          herdById={herdById}
        />
        <TasksPrintButton
          tasks={printableTasks}
          speciesName={speciesProfile.name}
          settings={settings}
          filterLabel={filterLabel}
          herdById={herdById}
        />
        <button
          type="button"
          onClick={() => setClearOverdueConfirmOpen(true)}
          disabled={outdatedTasks.length === 0 || clearOverdueBusy}
          className="min-h-11 px-3 py-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-xs font-semibold text-[var(--workspace-ink)] disabled:opacity-50"
        >
          Clear outdated and overdue tasks
        </button>
        <button
          ref={seasonalTriggerRef}
          type="button"
          disabled={seasonalBusy}
          aria-expanded={seasonalMenuOpen}
          onClick={() => {
            setSeasonalMenuOpen((prev) => {
              const next = !prev;
              if (!next) setSelectedPackId(null);
              return next;
            });
          }}
          className="min-h-11 px-3 py-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-xs font-semibold text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] disabled:opacity-50"
        >
          Seasonal Checklists
        </button>
        <button
          type="button"
          ref={addTaskButtonRef}
          onClick={() => {
            if (showForm) {
              closeTaskForm();
              return;
            }
            setEditingTaskId(null);
            setTaskTitle('');
            setTaskAnimalId('');
            setTaskZone('');
            setTaskDueIso(todayDateIso());
            setShowForm(true);
          }}
          className="min-h-11 px-3 py-1 rounded-xl border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-xs font-semibold text-[var(--workspace-ink)] inline-flex items-center gap-1.5 sm:ml-auto"
        >
          {showForm ? 'Cancel' : 'Add Task'}
        </button>
      </div>

      {distinctZones.length > 0 && (
        <div
          role="group"
          aria-label="Filter tasks by zone or person"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            aria-pressed={zoneFilter === TASK_ZONE_ALL}
            onClick={() => setZoneFilter(TASK_ZONE_ALL)}
            className={`min-h-11 px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
              zoneFilter === TASK_ZONE_ALL
                ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] hover:bg-[var(--workspace-subtle)]'
            }`}
          >
            All zones
          </button>
          {distinctZones.map((zone) => {
            const selected = zoneFilter.toLowerCase() === zone.toLowerCase();
            return (
              <button
                key={zone.toLowerCase()}
                type="button"
                aria-pressed={selected}
                onClick={() => setZoneFilter(selected ? TASK_ZONE_ALL : zone)}
                className={`min-h-11 px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                  selected
                    ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                    : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] hover:bg-[var(--workspace-subtle)]'
                }`}
              >
                {zone}
              </button>
            );
          })}
          {hasUnassignedTasks && (
            <button
              type="button"
              aria-pressed={zoneFilter === TASK_ZONE_UNASSIGNED}
              onClick={() =>
                setZoneFilter(zoneFilter === TASK_ZONE_UNASSIGNED ? TASK_ZONE_ALL : TASK_ZONE_UNASSIGNED)
              }
              className={`min-h-11 px-3 py-1 rounded-xl border text-xs font-semibold inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                zoneFilter === TASK_ZONE_UNASSIGNED
                  ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                  : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] hover:bg-[var(--workspace-subtle)]'
              }`}
            >
              Unassigned
            </button>
          )}
        </div>
      )}

      {seasonalMenuOpen && (
        <div className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-3 space-y-2.5">
          <div className="text-xs font-semibold text-[var(--workspace-ink)]">
            Choose a seasonal barn checklist to preview
          </div>
          <div className="flex flex-wrap gap-2">
            {visibleSeasonalPacks.map((pack) => {
              const selected = selectedPackId === pack.id;
              return (
                <button
                  key={pack.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={seasonalBusy}
                  onClick={() => {
                    setSeasonalMessage('');
                    setSelectedPackId(selected ? null : pack.id);
                  }}
                  className={`min-h-11 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-50 ${
                    selected
                      ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                      : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
                  }`}
                >
                  {pack.label}
                </button>
              );
            })}
          </div>

          {selectedSeasonalPack && seasonalPlan && (
            <div
              role="region"
              aria-label="Seasonal checklist preview"
              className="rounded-xl border border-[var(--workspace-sage)]/60 bg-[var(--workspace-canvas)] p-3 space-y-2"
            >
              <div>
                <div className="text-xs font-semibold text-[var(--workspace-ink)]">
                  {selectedSeasonalPack.label}
                </div>
                <p className="text-[11px] text-[var(--workspace-muted)]">
                  {selectedSeasonalPack.description}
                </p>
              </div>
              {seasonalPlan.toCreate.length > 0 ? (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--workspace-ink)]">
                    To add ({seasonalPlan.toCreate.length})
                  </div>
                  <ul className="list-disc pl-5 text-xs text-[var(--workspace-ink)] space-y-0.5">
                    {seasonalPlan.toCreate.map((item) => (
                      <li key={item.title}>
                        {item.title} — {item.category}, {item.priority}
                        {item.dueDateIso ? `, due ${formatReadableDate(item.dueDateIso)}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-xs text-[var(--workspace-muted)]">
                  Every chore in this checklist already exists as an open task for {speciesProfile.name}.
                </p>
              )}
              {seasonalPlan.skippedTitles.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--workspace-muted)]">
                    Skipped open duplicates ({seasonalPlan.skippedTitles.length})
                  </div>
                  <ul className="list-disc pl-5 text-[11px] text-[var(--workspace-muted)] space-y-0.5">
                    {seasonalPlan.skippedTitles.map((title) => (
                      <li key={title}>{title}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={seasonalPlan.toCreate.length === 0 || seasonalBusy}
                  onClick={() => void confirmAddSeasonalPack()}
                  className="min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold disabled:opacity-50"
                >
                  {seasonalBusy
                    ? 'Adding…'
                    : `Add ${seasonalPlan.toCreate.length} ${seasonalPlan.toCreate.length === 1 ? 'task' : 'tasks'}`}
                </button>
                <button
                  ref={seasonalCancelRef}
                  type="button"
                  disabled={seasonalBusy}
                  onClick={() => {
                    setSelectedPackId(null);
                    seasonalTriggerRef.current?.focus();
                  }}
                  className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-semibold disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <p
        role="status"
        aria-live="polite"
        className={
          seasonalMessage
            ? 'text-xs font-medium text-[var(--workspace-ink)]'
            : 'sr-only'
        }
      >
        {seasonalMessage}
      </p>

      {snoozableOverdueTasks.length >= 2 && tomorrowIso && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            ref={pushOverdueTriggerRef}
            type="button"
            onClick={() => setPushOverdueConfirmOpen(true)}
            disabled={pushOverdueBusy}
            className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-sage)] bg-[var(--workspace-surface)] text-xs font-semibold text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] disabled:opacity-50"
          >
            Push all overdue to Tomorrow ({snoozableOverdueTasks.length})
          </button>
        </div>
      )}

      {pushOverdueConfirmOpen && snoozableOverdueTasks.length >= 2 && tomorrowIso && (
        <div
          role="region"
          aria-label="Confirm push overdue tasks to tomorrow"
          className="rounded-xl border border-[var(--workspace-sage)]/60 bg-[var(--workspace-canvas)] p-3 space-y-2"
        >
          <p className="text-xs font-semibold text-[var(--workspace-ink)]">
            {`Move ${snoozableOverdueTasks.length} overdue tasks to ${tomorrowReadable}?`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void pushAllOverdueToTomorrow()}
              disabled={pushOverdueBusy}
              className="min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold disabled:opacity-60"
            >
              {pushOverdueBusy ? 'Moving…' : `Move ${snoozableOverdueTasks.length} tasks`}
            </button>
            <button
              ref={pushOverdueCancelRef}
              type="button"
              onClick={() => {
                returnFocusToPushTriggerRef.current = true;
                setPushOverdueConfirmOpen(false);
              }}
              className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {pushOverdueMessage && (
        <p
          role="status"
          aria-live="polite"
          className="text-xs font-medium text-[var(--workspace-sage)]"
        >
          {pushOverdueMessage}
        </p>
      )}

      {clearOverdueConfirmOpen && (
        <div
          role="group"
          aria-label="Confirm clear outdated and overdue tasks"
          className="rounded-xl border border-[var(--workspace-terracotta)]/40 bg-[var(--workspace-canvas)] p-3 space-y-2"
        >
          <p role="alert" className="text-xs font-semibold text-[var(--workspace-ink)]">
            {`Clear ${outdatedTasks.length} overdue (outdated) ${outdatedTasks.length === 1 ? 'task' : 'tasks'}? ${outdatedTasks.length === 1 ? 'It' : 'They'} will be deleted.`}
          </p>
          <ul aria-label="Overdue tasks to clear" className="list-disc pl-5 text-[11px] text-[var(--workspace-ink)] space-y-0.5">
            {outdatedTasks.map((task) => (
              <li key={task.id}>
                {task.title} — {formatReadableDate(task.dueDateIso)}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-[var(--workspace-muted)]">
            Only open tasks due before today are deleted. Completed tasks, tasks due today or later,
            tasks with no due date, and animals are not touched.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void clearOverdueTasks()}
              disabled={clearOverdueBusy}
              className="min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-terracotta-button)] text-white text-xs font-semibold disabled:opacity-60"
            >
              {clearOverdueBusy
                ? 'Clearing…'
                : `Clear ${outdatedTasks.length} ${outdatedTasks.length === 1 ? 'task' : 'tasks'}`}
            </button>
            <button
              type="button"
              onClick={() => setClearOverdueConfirmOpen(false)}
              className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {clearOverdueMessage && (
        <p role="status" className="text-[11px] font-semibold text-[var(--workspace-ink)]">
          {clearOverdueMessage}
        </p>
      )}

      {showForm && (
        <NewTaskForm
          speciesProfile={speciesProfile}
          activeAnimals={formAnimals}
          taskTitle={taskTitle}
          err={[taskTitleError, setTaskTitleError]}
          titleInputRef={taskTitleInputRef}
          setTaskTitle={setTaskTitle}
          taskCategory={taskCategory}
          setTaskCategory={setTaskCategory}
          taskPriority={taskPriority}
          setTaskPriority={setTaskPriority}
          taskDueIso={taskDueIso}
          setTaskDueIso={setTaskDueIso}
          taskAnimalId={taskAnimalId}
          setTaskAnimalId={setTaskAnimalId}
          assigneeZone={taskZone}
          setAssigneeZone={setTaskZone}
          zoneSuggestions={distinctZones}
          submitTask={submitTaskForm}
          isSubmitting={isSubmitting}
          onCancel={closeTaskForm}
        />
      )}

      <SaveFailureNotice scope="tasks" />

      <section
        ref={taskListRef}
        tabIndex={-1}
        aria-label="Task list"
        // Phone bottom space: the fixed bottom bar (3.5rem) plus a little, so the last row clears it
        // with room to tap; md and up hide the bar, so the space goes back to zero there.
        className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl divide-y divide-[var(--workspace-border)] pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-0"
      >
        {visible.length === 0 ? (
          <p className="p-5 text-sm text-[var(--workspace-muted)]">
            {filter === 'done'
              ? 'No tasks are ticked off yet. Add a task above, tick it off when it is done, and it will show here.'
              : 'No tasks yet — press Add Task above to add one.'}
          </p>
        ) : (
          <div
            ref={tasksVirtual.scrollContainerRef}
            role="region"
            aria-label="Task rows"
            tabIndex={0}
          >
          {tasksVirtual.windowRange.paddingTop > 0 && (
            <div aria-hidden="true" style={{ height: `${tasksVirtual.windowRange.paddingTop}px` }} />
          )}
          <div className="divide-y divide-[var(--workspace-border)]">
          {windowedTasks.map((baseTask) => {
            const task = heldDoneTasks[baseTask.id] ?? baseTask;
            const linkedStatus = linkedStatusFor(task);
            const statusWord = statusWordFor(task, todayIso);
            return (
            <div key={task.id} className="p-3 sm:px-4 flex flex-wrap items-start gap-2.5">
              <button
                type="button"
                onClick={() => void toggleTask(task)}
                aria-label={`${task.completed ? 'Reopen' : 'Complete'} ${task.title}${
                  statusWord ? ` (${statusWord})` : ''
                }`}
                aria-pressed={task.completed}
                className="min-h-11 min-w-11 inline-flex items-center justify-center text-[var(--workspace-sage)]"
              >
                {task.completed ? (
                  <CheckCircle2 className="w-4.5 h-4.5" aria-hidden="true" />
                ) : (
                  <Circle className="w-4.5 h-4.5" aria-hidden="true" />
                )}
              </button>
              <div className="min-w-0 flex-1 space-y-1">
                <div
                  className={`min-w-0 break-words text-sm ${
                    task.completed
                      ? 'line-through text-[var(--workspace-muted)]'
                      : 'font-medium text-[var(--workspace-ink)]'
                  }`}
                >
                  {task.title}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {task.completed && (
                    <>
                      <span className="px-1.5 py-0.5 rounded border border-[var(--workspace-border)] bg-[var(--workspace-subtle)] font-semibold text-[var(--workspace-ink)]">
                        Completed
                      </span>
                      <button
                        type="button"
                        onClick={() => void toggleTask(task)}
                        aria-label={`Undo ${task.title}`}
                        className="min-h-11 min-w-11 px-1.5 py-0.5 rounded border border-[var(--workspace-border)] bg-[var(--workspace-surface)] font-semibold underline hover:bg-[var(--workspace-subtle)]"
                      >
                        Undo
                      </button>
                    </>
                  )}
                  <span className={`font-mono ${dueTone(task, todayIso)}`}>
                    {dueLabel(task, todayIso)}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--workspace-subtle)] border border-[var(--workspace-border)]">
                    {task.category}
                  </span>
                  {(() => {
                    const zoneLabel = normalizeTaskZone(task.assigneeZone);
                    return zoneLabel ? (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-[var(--workspace-muted)]">
                        {zoneLabel}
                      </span>
                    ) : null;
                  })()}
                  {task.priority !== 'Normal' && (
                    <span
                      className={`px-1.5 py-0.5 rounded border font-semibold ${
                        task.priority === 'High'
                          ? 'border-[var(--workspace-danger)] text-[var(--workspace-danger)]'
                          : 'border-[var(--workspace-border)] text-[var(--workspace-muted)]'
                      }`}
                    >
                      {task.priority}
                    </span>
                  )}
                  {task.linkedAnimalId ? (
                    <button
                      type="button"
                      onClick={() => onOpenAnimal(task.linkedAnimalId)}
                      className="min-h-11 max-w-full break-words text-left px-1.5 py-0.5 rounded border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)]"
                    >
                      {task.linkedAnimalName || task.linkedAnimalId}
                    </button>
                  ) : (
                    task.linkedAnimalName && (
                      <span className="max-w-full break-words px-1.5 py-0.5 rounded bg-[var(--workspace-subtle)] border border-[var(--workspace-border)] text-[var(--workspace-muted)]">
                        {task.linkedAnimalName}
                      </span>
                    )
                  )}
                  {linkedStatus && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--workspace-subtle)] border border-[var(--workspace-border)] text-[var(--workspace-muted)] font-semibold">
                      {linkedStatus}
                    </span>
                  )}
                </div>
                {canSnoozeTask(task, todayIso) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {([
                      [1, 'Tomorrow', 'to tomorrow'],
                      [3, '+3d', '+3 days'],
                      [7, '+1 wk', '+1 week'],
                    ] as const).map(([days, label, spoken]) => (
                      <button
                        key={label}
                        type="button"
                        disabled={busyTaskId !== null || pushOverdueBusy}
                        onClick={() => void snoozeTask(task, days)}
                        aria-label={`Snooze ${task.title} ${spoken}`}
                        className="min-h-11 min-w-11 px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[11px] font-semibold hover:bg-[var(--workspace-subtle)] disabled:opacity-50"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <ActionNotice
                  notice={noticeTaskId === task.id ? actionNotice.notice : null}
                  onDismiss={actionNotice.dismiss}
                />
              </div>
              {pendingDeleteId === task.id ? (
                <div
                  onKeyDown={(event) => {
                    if (event.key !== 'Escape') return;
                    event.stopPropagation();
                    returnFocusTaskIdRef.current = task.id;
                    setPendingDeleteId(null);
                  }}
                  className="basis-full flex flex-wrap items-center gap-2 rounded-lg border border-[var(--workspace-danger)]/60 bg-[var(--workspace-terracotta-tint)]/40 p-2"
                >
                  <span
                    role="alert"
                    className="flex-1 min-w-[180px] text-[11px] font-medium text-[var(--workspace-danger)]"
                  >
                    Delete “{task.title}”? This cannot be undone.
                  </span>
                  <button
                    type="button"
                    disabled={deletingTaskId !== null}
                    onClick={() => {
                      if (deletingTaskId !== null) return;
                      setPendingDeleteId(null);
                      setDeletingTaskId(task.id);
                      void Promise.resolve(onDeleteTask(task.id)).finally(() =>
                        setDeletingTaskId(null)
                      );
                      taskListRef.current?.focus();
                    }}
                    className="min-h-11 px-2.5 py-1 rounded-lg bg-[var(--workspace-danger)] text-[var(--workspace-on-danger)] text-[11px] font-semibold"
                  >
                    Yes, delete
                  </button>
                  <button
                    ref={keepDeleteButtonRef}
                    type="button"
                    onClick={() => {
                      returnFocusTaskIdRef.current = task.id;
                      setPendingDeleteId(null);
                    }}
                    className="min-h-11 px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] text-[11px]"
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    ref={(element) => {
                      if (element) editTriggerRefs.current.set(task.id, element);
                      else editTriggerRefs.current.delete(task.id);
                    }}
                    type="button"
                    onClick={() => startEditTask(task)}
                    aria-label={`Edit ${task.title}`}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg text-[var(--workspace-muted)] hover:text-[var(--workspace-sage)] hover:bg-[var(--workspace-subtle)]"
                  >
                    <Edit3 className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    ref={(element) => {
                      if (element) deleteTriggerRefs.current.set(task.id, element);
                      else deleteTriggerRefs.current.delete(task.id);
                    }}
                    type="button"
                    onClick={() => setPendingDeleteId(task.id)}
                    aria-label={`Delete ${task.title}`}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center text-[var(--workspace-muted)] hover:text-[var(--workspace-danger)]"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
            );
          })}
          </div>
          {tasksVirtual.windowRange.paddingBottom > 0 && (
            <div aria-hidden="true" style={{ height: `${tasksVirtual.windowRange.paddingBottom}px` }} />
          )}
          </div>
        )}
      </section>
    </div>
  );
}
