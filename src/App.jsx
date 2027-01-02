import { useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase';
import './App.css';

const STORAGE_KEYS = {
  profile: 'lifeos_profile_v1',
  milestones: 'lifeos_milestones_v1',
  tasks: 'lifeos_tasks_v1',
  expenses: 'lifeos_expenses_v1',
  dark: 'lifeos_dark_v1',
};

const DEFAULT_PROFILE = {
  name: 'Kiên',
  birthDate: '1999-06-03',
  monthlyBudget: 80000,
  currency: '¥',
};

const DEFAULT_MILESTONES = [
  { id: 'm1', title: 'Ở Nhật', emoji: '🇯🇵', startDate: '2024-04-01' },
  { id: 'm2', title: 'Ngày yêu', emoji: '💖', startDate: '2025-02-14' },
];

const toYMD = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const calcAgeAndBirthday = (birthDateStr) => {
  const today = new Date();
  const birth = new Date(`${birthDateStr}T00:00:00`);
  if (Number.isNaN(birth.getTime())) {
    return { years: 0, months: 0, days: 0, daysToBirthday: 0 };
  }

  let years = today.getFullYear() - birth.getFullYear();
  let months = today.getMonth() - birth.getMonth();
  let days = today.getDate() - birth.getDate();

  if (days < 0) {
    const prevMonthLastDay = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
    days += prevMonthLastDay;
    months -= 1;
  }
  if (months < 0) {
    months += 12;
    years -= 1;
  }

  const nextBday = new Date(today.getFullYear(), birth.getMonth(), birth.getDate());
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (nextBday < todayMid) nextBday.setFullYear(today.getFullYear() + 1);
  const daysToBirthday = Math.round((nextBday - todayMid) / 86400000);

  return {
    years: Math.max(0, years),
    months: Math.max(0, months),
    days: Math.max(0, days),
    daysToBirthday,
  };
};

const daysSince = (startStr) => {
  const start = new Date(`${startStr}T00:00:00`);
  if (Number.isNaN(start.getTime())) return 0;
  const now = new Date();
  const midNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.floor((midNow - start) / 86400000));
};

const getMonthWeeks = (year, monthIndex) => {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const weeks = [];
  let start = 1;
  let index = 1;

  while (start <= lastDay) {
    const end = Math.min(lastDay, start + 6);
    weeks.push({
      id: index,
      label: `Tuần ${index}`,
      range: `${start}/${monthIndex + 1} - ${end}/${monthIndex + 1}`,
      startDay: start,
      endDay: end,
    });
    start = end + 1;
    index += 1;
  }
  return weeks;
};

const readLocal = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const isTaskDone = (task) => Boolean(task?.done) || task?.status === 'done';

const NAV_ITEMS = [
  { id: 'overview', label: 'Tổng quan', icon: '✦' },
  { id: 'stats', label: 'Thống kê', icon: '◔' },
  { id: 'tasks', label: 'Công việc', icon: '✓' },
  { id: 'finance', label: 'Tài chính', icon: '¥' },
  { id: 'schedule', label: 'Lịch trình', icon: '▦' },
];

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [splashMinimumDone, setSplashMinimumDone] = useState(false);

useEffect(() => {
  const timer = setTimeout(() => {
    setSplashMinimumDone(true);
  }, 2500);

  return () => clearTimeout(timer);
}, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [updateAvailable, setUpdateAvailable] = useState(false);

  const [dark, setDark] = useState(() => readLocal(STORAGE_KEYS.dark, false));
  const [tab, setTab] = useState('overview');

  const [profile, setProfile] = useState(() => readLocal(STORAGE_KEYS.profile, DEFAULT_PROFILE));
  const [editingProfile, setEditingProfile] = useState(false);

  const [milestones, setMilestones] = useState(() => readLocal(STORAGE_KEYS.milestones, DEFAULT_MILESTONES));
  const [milestoneModal, setMilestoneModal] = useState(null);

  const [tasks, setTasks] = useState(() => readLocal(STORAGE_KEYS.tasks, []));
  const [taskFilter, setTaskFilter] = useState('all');
  const [taskForm, setTaskForm] = useState({
    title: '',
    startDate: toYMD(),
    dueDate: toYMD(),
    priority: 'high',
    note: '',
  });
  const [taskSearch, setTaskSearch] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState('all');
  const [editingTask, setEditingTask] = useState(null);
  const openTaskList = (status = 'all') => {
  setTab('tasks');
  setTaskStatusFilter(status);
  setTaskFilter('all');
  };
  const [workspaceId, setWorkspaceId] = useState(null);
  const [expenses, setExpenses] = useState(() => readLocal(STORAGE_KEYS.expenses, []));
  const [incomes, setIncomes] = useState([]);
  const [savingsGoals, setSavingsGoals] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [selectedBudgetMonth, setSelectedBudgetMonth] = useState(
  new Date().toISOString().slice(0, 7)
);
  const [editingBudget, setEditingBudget] = useState(null);

const [budgetForm, setBudgetForm] = useState({
  category: 'Ăn uống',
  monthly_limit: '',
  budget_month: `${new Date().toISOString().slice(0, 7)}-01`,
});
  const [savingsTransactions, setSavingsTransactions] = useState([]);

const [transactionForm, setTransactionForm] = useState({
  type: 'deposit',
  amount: '',
  note: '',
  transaction_date: new Date().toISOString().slice(0, 10),
});
  const [editingSavingsGoal, setEditingSavingsGoal] = useState(null);

const [savingsForm, setSavingsForm] = useState({
  title: '',
  target_amount: '',
  saved_amount: '',
  deadline: '',
});
const [incomeForm, setIncomeForm] = useState({
  title: '',
  amount: '',
  category: 'Lương',
  date: toYMD(),
});
  const [events, setEvents] = useState([]);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(toYMD());
  const [eventModal, setEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [eventForm, setEventForm] = useState({
    title: '',
    event_date: toYMD(),
    start_time: '',
    notes: '',
  });
  const [selectedWeek, setSelectedWeek] = useState(null);

  const [selectedStatsMonth, setSelectedStatsMonth] = useState(() => {
  const today = toYMD();
  return today.slice(0, 7);
});
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    amount: '',
    category: 'Ăn uống',
    date: toYMD(),
  });
  const [editingIncome, setEditingIncome] = useState(null);
  const [editingExpense, setEditingExpense] = useState(null);
  const pushNotice = (msg) => {
    setNotice(msg);
    window.clearTimeout(pushNotice._t);
    pushNotice._t = window.setTimeout(() => setNotice(''), 2600);
  };
  const applyPwaUpdate = async () => {
  const registration = await navigator.serviceWorker.getRegistration();

  if (registration?.waiting) {
    registration.waiting.postMessage({
      type: 'SKIP_WAITING',
    });
  }
};
useEffect(() => {
  const handleUpdateAvailable = () => {
    setUpdateAvailable(true);
  };

  window.addEventListener('pwa-update-available', handleUpdateAvailable);

  return () => {
    window.removeEventListener('pwa-update-available', handleUpdateAvailable);
  };
}, []);
useEffect(() => {
  let refreshing = false;

  const handleControllerChange = () => {
    if (refreshing) return;

    refreshing = true;
    window.location.reload();
  };

  navigator.serviceWorker?.addEventListener(
    'controllerchange',
    handleControllerChange
  );

  return () => {
    navigator.serviceWorker?.removeEventListener(
      'controllerchange',
      handleControllerChange
    );
  };
}, []);
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.dark, JSON.stringify(dark));
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
  }, [profile]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.milestones, JSON.stringify(milestones));
  }, [milestones]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.expenses, JSON.stringify(expenses));
  }, [expenses]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    (async () => {
     const [tRes, eRes, mRes, pRes, evRes, wRes, iRes, sRes, stRes, bRes] = await Promise.all([
  supabase.from('tasks').select('*').eq('created_by', userId).order('created_at', { ascending: false }),

  supabase.from('expenses').select('*').eq('user_id', userId).order('spent_at', { ascending: false }),

  supabase.from('milestones').select('*').eq('created_by', userId),

  supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),

  supabase.from('events').select('*').eq('created_by', userId).order('event_date', { ascending: true }),

  supabase
  .from('workspaces')
  .select('id')
  .eq('owner_id', userId)
  .eq('is_personal', true)
  .limit(1)
  .maybeSingle(),

  supabase.from('incomes').select('*').eq('user_id', userId).order('received_at', { ascending: false }),
  supabase
  .from('savings_goals')
  .select('*')
  .eq('user_id', userId)
  .order('created_at', { ascending: false }),
  supabase.from('savings_transactions').select('*').eq('user_id', userId).order('transaction_date', { ascending: false }),
  supabase.from('budgets').select('*').eq('user_id', userId).order('budget_month', { ascending: false }),
]);
if (wRes.error) {
  pushNotice(`Lỗi tải workspace: ${wRes.error.message}`);
} else if (wRes.data?.id) {
  setWorkspaceId(wRes.data.id);
} else {
  setWorkspaceId(null);
  pushNotice('Không tìm thấy workspace cá nhân');
}
      if (!tRes.error && tRes.data?.length) setTasks(tRes.data);
      if (eRes.error) {
  pushNotice(`Lỗi tải chi tiêu: ${eRes.error.message}`);
} else {
  setExpenses(eRes.data || []);
}
if (iRes.error) {
  console.error('Lỗi tải thu nhập:', iRes.error);
  pushNotice(`Lỗi tải thu nhập: ${iRes.error.message}`);
  setIncomes([]);
} else {
  setIncomes(Array.isArray(iRes.data) ? iRes.data : []);
}
if (sRes.error) {
  console.error('Lỗi tải mục tiêu tiết kiệm:', sRes.error);
  setSavingsGoals([]);
} else {
  setSavingsGoals(sRes.data || []);
  setSavingsTransactions(stRes.data || []);
  setBudgets(bRes.data || []);
}
      if (!evRes.error) setEvents(evRes.data || []);

      if (!mRes.error && mRes.data?.length) {
        setMilestones(
          mRes.data.map((m) => ({
            id: m.id,
            title: m.title,
            emoji: m.emoji || '✨',
            startDate: m.start_date || m.startDate || toYMD(),
          }))
        );
      }

      if (!pRes.error && pRes.data) {
        setProfile((prev) => ({
          ...prev,
          name: pRes.data.full_name || prev.name,
          birthDate: pRes.data.birth_date || prev.birthDate,
          monthlyBudget: pRes.data.monthly_budget ?? prev.monthlyBudget,
        }));
      }
    })();
  }, [session?.user?.id]);

  const todayStr = toYMD();
  const monthKey = todayStr.slice(0, 7);
  const [yearNum, monthNum] = monthKey.split('-').map(Number);

  const calendarYear = calendarMonth.getFullYear();
  const calendarMonthIndex = calendarMonth.getMonth();
  const calendarMonthNum = calendarMonthIndex + 1;
  const calendarDays = new Date(calendarYear, calendarMonthIndex + 1, 0).getDate();
  const firstWeekday = new Date(calendarYear, calendarMonthIndex, 1).getDay();

  const eventDatesSet = useMemo(() => new Set(events.map((ev) => ev.event_date)), [events]);

  const selectedEvents = useMemo(
    () =>
      events
        .filter((event) => event.event_date === selectedDate)
        .sort((a, b) => (a.start_time || '').localeCompare(b.start_time || '')),
    [events, selectedDate]
  );
const upcomingEvents = useMemo(
  () =>
    events
      .filter((ev) => ev.event_date >= todayStr)
      .sort(
        (a, b) =>
          a.event_date.localeCompare(b.event_date) ||
          (a.start_time || '').localeCompare(b.start_time || '')
      )
      .slice(0, 5),
  [events, todayStr]
);
  const [statsYear, statsMonth] = selectedStatsMonth.split('-').map(Number);

const weeks = useMemo(
  () => getMonthWeeks(statsYear, statsMonth - 1),
  [statsYear, statsMonth]
);
  const ageInfo = useMemo(() => calcAgeAndBirthday(profile.birthDate), [profile.birthDate]);
const recentActivities = useMemo(() => {
  const taskItems = tasks.map((task) => ({
    id: `task-${task.id}`,
    title: task.title,
    type: 'task',
    icon: '✅',
    description: isTaskDone(task) ? 'Đã hoàn thành công việc' : 'Công việc',
    createdAt: task.created_at,
  }));

  const expenseItems = expenses.map((expense) => ({
    id: `expense-${expense.id}`,
    title: expense.title,
    type: 'expense',
    icon: '💰',
    description: `Chi tiêu ${Number(expense.amount).toLocaleString('ja-JP')} ¥`,
    createdAt: expense.created_at || expense.spent_at,
  }));

  const eventItems = events.map((event) => ({
    id: `event-${event.id}`,
    title: event.title,
    type: 'event',
    icon: '📅',
    description: `Sự kiện ngày ${event.event_date}`,
    createdAt: event.created_at || event.event_date,
  }));

  return [...taskItems, ...expenseItems, ...eventItems]
    .filter((item) => item.createdAt)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() -
        new Date(a.createdAt).getTime()
    )
    .slice(0, 6);
}, [tasks, expenses, events]);
const taskReminders = useMemo(() => {
  const pendingTasks = tasks.filter((task) => !isTaskDone(task));

  const overdue = pendingTasks.filter(
    (task) => task.due_date && task.due_date < todayStr
  );

  const dueToday = pendingTasks.filter(
    (task) => task.due_date === todayStr
  );

  const upcoming = pendingTasks.filter(
    (task) => task.due_date && task.due_date > todayStr
  );

  return {
    overdue,
    dueToday,
    upcoming: upcoming.sort((a, b) =>
      a.due_date.localeCompare(b.due_date)
    ),
  };
}, [tasks, todayStr]);
const monthlyOverview = useMemo(() => {
  const monthExpenses = expenses.filter((expense) => {
    const date = expense.spent_at || expense.date || '';
    return date.startsWith(monthKey);
  });

  const monthSpend = monthExpenses.reduce(
    (sum, expense) => sum + Number(expense.amount || 0),
    0
  );

  const budget = Number(profile.monthlyBudget || 0);

  const completedThisMonth = tasks.filter((task) => {
    const completed = isTaskDone(task);
    const date = task.updated_at || task.created_at || '';
    return completed && date.startsWith(monthKey);
  }).length;

  const eventsThisMonth = events.filter(
    (event) => event.event_date?.startsWith(monthKey)
  ).length;

  return {
    monthSpend,
    budget,
    budgetPercent: budget > 0
      ? Math.min(Math.round((monthSpend / budget) * 100), 100)
      : 0,
    completedThisMonth,
    eventsThisMonth,
  };
}, [expenses, tasks, events, profile.monthlyBudget, monthKey]);
  const monthExpenses = useMemo(
  () =>
    expenses.filter((e) =>
      (e.spent_at || e.date || '').startsWith(selectedStatsMonth)
    ),
  [expenses, selectedStatsMonth]
);

  const weekTotals = useMemo(() => {
    return weeks.map((w) => {
      const sum = monthExpenses
        .filter((e) => {
          const d = Number((e.spent_at || e.date || '').slice(8, 10));
          return d >= w.startDay && d <= w.endDay;
        })
        .reduce((acc, item) => acc + Number(item.amount || 0), 0);
      return { ...w, total: sum };
    });
  }, [weeks, monthExpenses]);

  const filteredExpenses = useMemo(() => {
    if (!selectedWeek) return monthExpenses;
    const w = weeks.find((item) => item.id === selectedWeek);
    if (!w) return monthExpenses;
    return monthExpenses.filter((e) => {
      const d = Number((e.spent_at || e.date || '').slice(8, 10));
      return d >= w.startDay && d <= w.endDay;
    });
  }, [selectedWeek, weeks, monthExpenses]);

  const totalMonthSpend = useMemo(
    () => monthExpenses.reduce((acc, item) => acc + Number(item.amount || 0), 0),
    [monthExpenses]
  );
const monthIncomes = useMemo(() => {
  return incomes.filter((item) =>
    (item.received_at || '').startsWith(selectedStatsMonth)
  );
}, [incomes, selectedStatsMonth]);
const weeklyIncomeTotals = useMemo(() => {
  return weeks.map((w) => {
    const sum = monthIncomes
      .filter((item) => {
        const d = Number((item.received_at || '').slice(8, 10));
        return d >= w.startDay && d <= w.endDay;
      })
      .reduce((acc, item) => acc + Number(item.amount || 0), 0);

    return { ...w, total: sum };
  });
}, [weeks, monthIncomes]);
const totalMonthIncome = useMemo(
  () =>
    monthIncomes.reduce(
      (acc, item) => acc + Number(item.amount || 0),
      0
    ),
  [monthIncomes]
);

const monthlyBalance = totalMonthIncome - totalMonthSpend;

const spendingRate =
  totalMonthIncome > 0
    ? Math.round((totalMonthSpend / totalMonthIncome) * 100)
    : 0;
    const previousMonthKey = (() => {
  const date = new Date(statsYear, statsMonth - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
})();

const previousMonthExpenses = useMemo(
  () => expenses.filter((e) =>
    (e.spent_at || e.date || '').startsWith(previousMonthKey)
  ),
  [expenses, previousMonthKey]
);

const previousMonthIncomes = useMemo(
  () => incomes.filter((item) =>
    (item.received_at || '').startsWith(previousMonthKey)
  ),
  [incomes, previousMonthKey]
);

const previousMonthSpend = previousMonthExpenses.reduce(
  (sum, item) => sum + Number(item.amount || 0),
  0
);

const previousMonthIncome = previousMonthIncomes.reduce(
  (sum, item) => sum + Number(item.amount || 0),
  0
);

const incomeChange = previousMonthIncome > 0
  ? Math.round(((totalMonthIncome - previousMonthIncome) / previousMonthIncome) * 100)
  : null;

const expenseChange = previousMonthSpend > 0
  ? Math.round(((totalMonthSpend - previousMonthSpend) / previousMonthSpend) * 100)
  : null;
  const sixMonthTrend = useMemo(() => {
  return Array.from({ length: 6 }, (_, i) => {
    const date = new Date(statsYear, statsMonth - 1 - (5 - i), 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

    const income = incomes
      .filter((item) => (item.received_at || '').startsWith(key))
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const expense = expenses
      .filter((item) => (item.spent_at || item.date || '').startsWith(key))
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    return {
      month: `${date.getMonth() + 1}/${date.getFullYear()}`,
      income,
      expense,
    };
  });
}, [statsYear, statsMonth, incomes, expenses]);
const sixMonthSummary = useMemo(() => {
  const income = sixMonthTrend.reduce(
    (sum, item) => sum + item.income,
    0
  );

  const expense = sixMonthTrend.reduce(
    (sum, item) => sum + item.expense,
    0
  );

  return {
    income,
    expense,
    balance: income - expense,
  };
}, [sixMonthTrend]);
  const groupedTasks = useMemo(() => {
    const active = tasks.filter((t) => !isTaskDone(t));
    const attention = active.filter(
      (t) => (t.due_date && t.due_date <= todayStr) || t.priority === 'high'
    );
    const today = active.filter(
      (t) => (t.start_date || todayStr) <= todayStr && (!t.due_date || t.due_date >= todayStr)
    );
    const upcoming = active.filter((t) => (t.start_date || todayStr) > todayStr);
    return { attention, today, upcoming };
  }, [tasks, todayStr]);

  const categoryStats = useMemo(() => {
    const map = {};
    for (const item of monthExpenses) {
      const cat = item.category || 'Khác';
      map[cat] = (map[cat] || 0) + Number(item.amount || 0);
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [monthExpenses]);

  const handleSignIn = async (e) => {
    e.preventDefault();
    setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setAuthError(error.message);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const saveProfile = async () => {
    setEditingProfile(false);
    pushNotice('Đã lưu thông tin hồ sơ');
    if (session?.user?.id) {
      const { error } = await supabase.from('profiles').upsert({
        id: session.user.id,
        full_name: profile.name,
        birth_date: profile.birthDate,
        monthly_budget: Number(profile.monthlyBudget) || 0,
      });
      if (error) pushNotice(`Lỗi đồng bộ hồ sơ: ${error.message}`);
    }
  };
const startEditTask = (task) => {
  setEditingTask(task);

  setTaskForm({
    title: task.title || '',
    startDate: task.start_date || todayStr,
    dueDate: task.due_date || todayStr,
    priority: task.priority || 'high',
    note: task.notes || '',
  });

  setTab('tasks');

  setTimeout(() => {
    document.getElementById('task-form')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }, 100);
};
  const addTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim()) return;

    const userId = session?.user?.id;
    console.log('USER ID ĐANG ĐĂNG NHẬP:', userId);
    console.log('WORKSPACE RESPONSE:', wRes);
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    const dbPayload = {
      workspace_id: workspaceId,
      id,
      created_by: userId,
      title: taskForm.title.trim(),
      start_date: taskForm.startDate || todayStr,
      due_date: taskForm.dueDate || taskForm.startDate || todayStr,
      priority: taskForm.priority,
      notes: taskForm.note.trim(),
      status: 'todo',
      progress: 0,
      created_at: createdAt,
    };

    const localPayload = {
      ...dbPayload,
      done: false,
    };

    setTasks((prev) => [localPayload, ...prev]);
    setTaskForm({ title: '', startDate: todayStr, dueDate: todayStr, priority: 'high', note: '' });
    pushNotice('Đã thêm công việc');

    if (userId) {
      const { error } = await supabase.from('tasks').insert(dbPayload);
      if (error) {
        setTasks((prev) => prev.filter((t) => t.id !== id));
        pushNotice(`Lỗi lưu Supabase: ${error.message}`);
      }
    }
  };
 
const updateTask = async (e) => {
  e.preventDefault();

  if (!editingTask || !taskForm.title.trim()) return;

  const userId = session?.user?.id;

  if (!userId || !workspaceId) {
    pushNotice('Không tìm thấy workspace cá nhân');
    return;
  }

  const progress = Number(editingTask.progress ?? 0);

  const payload = {
    title: taskForm.title.trim(),
    start_date: taskForm.startDate || todayStr,
    due_date: taskForm.dueDate || taskForm.startDate || todayStr,
    priority: taskForm.priority,
    notes: taskForm.note.trim(),
    progress,
  };

  const { data, error } = await supabase
    .from('tasks')
    .update(payload)
    .eq('id', editingTask.id)
    .eq('created_by', userId)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi cập nhật công việc: ${error.message}`);
    return;
  }

  setTasks((prev) =>
    prev.map((t) =>
      t.id === editingTask.id
        ? { ...t, ...data, progress }
        : t
    )
  );

  setEditingTask(null);

  setTaskForm({
    title: '',
    startDate: todayStr,
    dueDate: todayStr,
    priority: 'high',
    note: '',
  });

  pushNotice(`Đã cập nhật công việc: ${progress}%`);
};

const deleteTask = async (task) => {
  const confirmed = window.confirm(
    `Bạn có chắc muốn xóa công việc "${task.title}" không?`
  );

  if (!confirmed) return;

  const userId = session?.user?.id;

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', task.id)
    .eq('created_by', userId);

  if (error) {
    pushNotice(`Lỗi xóa công việc: ${error.message}`);
    return;
  }

  setTasks((prev) => prev.filter((t) => t.id !== task.id));

  if (editingTask?.id === task.id) {
    setEditingTask(null);
  }

  pushNotice('Đã xóa công việc thành công');
};
 const toggleTask = async (task) => {
  const currentStatus = task.status || (isTaskDone(task) ? 'done' : 'todo');

  const nextStatus =
    currentStatus === 'todo'
      ? 'in_progress'
      : currentStatus === 'in_progress'
        ? 'done'
        : 'todo';

  const nextDone = nextStatus === 'done';

  setTasks((prev) =>
    prev.map((t) =>
      t.id === task.id
        ? { ...t, done: nextDone, status: nextStatus }
        : t
    )
  );

  if (session?.user?.id) {
    const { error } = await supabase
      .from('tasks')
      .update({ status: nextStatus })
      .eq('id', task.id)
      .eq('created_by', session.user.id);

    if (error) {
      pushNotice(`Lỗi cập nhật: ${error.message}`);
    } else {
      pushNotice('Đã đổi trạng thái công việc');
    }
  }
};
const addIncome = async (e) => {
  e.preventDefault();

  const amount = Number(incomeForm.amount);
  const userId = session?.user?.id;

  if (!incomeForm.title.trim() || amount <= 0) {
    pushNotice('Vui lòng nhập tên và số tiền thu nhập hợp lệ');
    return;
  }

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  const payload = {
    user_id: userId,
    title: incomeForm.title.trim(),
    amount,
    category: incomeForm.category || 'Khác',
    received_at: incomeForm.date || todayStr,
  };

  const { data, error } = await supabase
    .from('incomes')
    .insert(payload)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi lưu thu nhập: ${error.message}`);
    return;
  }

  setIncomes((prev) => [data, ...prev]);

  setIncomeForm({
    title: '',
    amount: '',
    category: 'Lương',
    date: todayStr,
  });

  pushNotice('Đã lưu thu nhập thành công');
};
const updateIncome = async (e) => {
  e.preventDefault();

  if (!editingIncome) return;

  const amount = Number(incomeForm.amount);

  if (!incomeForm.title.trim() || !Number.isFinite(amount) || amount <= 0) {
    pushNotice('Vui lòng nhập tên và số tiền thu nhập hợp lệ');
    return;
  }

  const { data, error } = await supabase
    .from('incomes')
    .update({
      title: incomeForm.title.trim(),
      amount,
      category: incomeForm.category || 'Khác',
      received_at: incomeForm.date,
    })
    .eq('id', editingIncome.id)
    .eq('user_id', session.user.id)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi cập nhật thu nhập: ${error.message}`);
    return;
  }

  setIncomes((prev) =>
    prev.map((item) => item.id === data.id ? data : item)
  );

  setEditingIncome(null);
  setIncomeForm({
    title: '',
    amount: '',
    category: 'Lương',
    date: todayStr,
  });

  pushNotice('Đã cập nhật thu nhập thành công');
};
const addSavingsGoal = async (e) => {
  e.preventDefault();

  const userId = session?.user?.id;
  const targetAmount = Number(savingsForm.target_amount);
  const savedAmount = Number(savingsForm.saved_amount || 0);

  if (!savingsForm.title.trim() || targetAmount <= 0) {
    pushNotice('Vui lòng nhập tên mục tiêu và số tiền hợp lệ');
    return;
  }

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  if (savedAmount < 0 || savedAmount > targetAmount) {
    pushNotice('Số tiền đã tiết kiệm phải từ 0 đến mục tiêu');
    return;
  }

  const payload = {
    user_id: userId,
    title: savingsForm.title.trim(),
    target_amount: targetAmount,
    saved_amount: savedAmount,
    deadline: savingsForm.deadline || null,
  };

  const { data, error } = await supabase
    .from('savings_goals')
    .insert(payload)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi lưu mục tiêu: ${error.message}`);
    return;
  }

  setSavingsGoals((prev) => [data, ...prev]);

  setSavingsForm({
    title: '',
    target_amount: '',
    saved_amount: '',
    deadline: '',
  });

  pushNotice('Đã thêm mục tiêu tiết kiệm!');
};
const addBudget = async (e) => {
  e.preventDefault();

  const userId = session?.user?.id;
  const amount = Number(budgetForm.monthly_limit);

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  if (!budgetForm.category.trim() || !Number.isFinite(amount) || amount <= 0) {
    pushNotice('Vui lòng nhập danh mục và ngân sách hợp lệ');
    return;
  }

  const payload = {
    user_id: userId,
    category: budgetForm.category.trim(),
    monthly_limit: amount,
    budget_month: budgetForm.budget_month,
  };

  const { data, error } = await supabase
    .from('budgets')
    .upsert(payload, {
      onConflict: 'user_id,category,budget_month',
    })
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi lưu ngân sách: ${error.message}`);
    return;
  }

  setBudgets((prev) => {
    const exists = prev.some((item) => item.id === data.id);
    return exists
      ? prev.map((item) => item.id === data.id ? data : item)
      : [data, ...prev];
  });

  setBudgetForm((prev) => ({
    ...prev,
    monthly_limit: '',
  }));

  pushNotice('Đã lưu ngân sách!');
};

const saveBudgetEdit = async (e) => {
  e.preventDefault();

  const userId = session?.user?.id;

  if (!userId || !editingBudget) {
    pushNotice('Không tìm thấy ngân sách cần sửa');
    return;
  }

  const amount = Number(editingBudget.monthly_limit);

  if (!editingBudget.category.trim() || !Number.isFinite(amount) || amount <= 0) {
    pushNotice('Vui lòng nhập danh mục và ngân sách hợp lệ');
    return;
  }

  const { data, error } = await supabase
    .from('budgets')
    .update({
      category: editingBudget.category.trim(),
      monthly_limit: amount,
    })
    .eq('id', editingBudget.id)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi sửa ngân sách: ${error.message}`);
    return;
  }

  setBudgets((prev) =>
    prev.map((item) => item.id === data.id ? data : item)
  );

  setEditingBudget(null);
  pushNotice('Đã cập nhật ngân sách!');
};

const deleteBudget = async (budget) => {
  const userId = session?.user?.id;

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  const { error } = await supabase
    .from('budgets')
    .delete()
    .eq('id', budget.id)
    .eq('user_id', userId);

  if (error) {
    pushNotice(`Lỗi xóa ngân sách: ${error.message}`);
    return;
  }

  setBudgets((prev) =>
    prev.filter((item) => item.id !== budget.id)
  );

  pushNotice('Đã xóa ngân sách!');
};
const updateSavingsGoal = async (goal, newAmount) => {
  const userId = session?.user?.id;
  const amount = Number(newAmount);

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  if (!Number.isFinite(amount) || amount < 0 || amount > Number(goal.target_amount)) {
    pushNotice('Số tiền không hợp lệ');
    return;
  }

  const { data, error } = await supabase
    .from('savings_goals')
    .update({ saved_amount: amount })
    .eq('id', goal.id)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi cập nhật mục tiêu: ${error.message}`);
    return;
  }

  setSavingsGoals((prev) =>
    prev.map((item) => item.id === goal.id ? data : item)
  );

  pushNotice('Đã cập nhật tiền tiết kiệm!');
};
const saveSavingsGoalEdit = async (e) => {
  e.preventDefault();

  const userId = session?.user?.id;

  if (!userId || !editingSavingsGoal) {
    pushNotice('Không tìm thấy mục tiêu cần chỉnh sửa');
    return;
  }

  const targetAmount = Number(editingSavingsGoal.target_amount);
  const savedAmount = Number(editingSavingsGoal.saved_amount);

  if (!editingSavingsGoal.title.trim() || targetAmount <= 0) {
    pushNotice('Vui lòng nhập tên và số tiền mục tiêu hợp lệ');
    return;
  }

  if (
    !Number.isFinite(savedAmount) ||
    savedAmount < 0 ||
    savedAmount > targetAmount
  ) {
    pushNotice('Số tiền đã tiết kiệm không hợp lệ');
    return;
  }

  const payload = {
    title: editingSavingsGoal.title.trim(),
    target_amount: targetAmount,
    saved_amount: savedAmount,
    deadline: editingSavingsGoal.deadline || null,
  };

  const { data, error } = await supabase
    .from('savings_goals')
    .update(payload)
    .eq('id', editingSavingsGoal.id)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi chỉnh sửa mục tiêu: ${error.message}`);
    return;
  }

  setSavingsGoals((prev) =>
    prev.map((goal) => goal.id === data.id ? data : goal)
  );

  setEditingSavingsGoal(null);
  pushNotice('Đã cập nhật mục tiêu tiết kiệm!');
};
const addSavingsTransaction = async (goal) => {
  const userId = session?.user?.id;
  const amount = Number(transactionForm.amount);

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    pushNotice('Vui lòng nhập số tiền hợp lệ');
    return;
  }

  const currentSaved = Number(goal.saved_amount || 0);

  const newSavedAmount =
    transactionForm.type === 'deposit'
      ? currentSaved + amount
      : currentSaved - amount;

  if (transactionForm.type === 'withdraw' && amount > currentSaved) {
    pushNotice('Số tiền rút vượt quá số dư tiết kiệm');
    return;
  }

  const transactionPayload = {
    user_id: userId,
    goal_id: goal.id,
    type: transactionForm.type,
    amount,
    note: transactionForm.note.trim() || null,
    transaction_date: transactionForm.transaction_date,
  };

  const { data: transaction, error: transactionError } = await supabase
    .from('savings_transactions')
    .insert(transactionPayload)
    .select()
    .single();

  if (transactionError) {
    pushNotice(`Lỗi lưu giao dịch: ${transactionError.message}`);
    return;
  }

  const { data: updatedGoal, error: goalError } = await supabase
    .from('savings_goals')
    .update({ saved_amount: newSavedAmount })
    .eq('id', goal.id)
    .eq('user_id', userId)
    .select()
    .single();

  if (goalError) {
    await supabase
      .from('savings_transactions')
      .delete()
      .eq('id', transaction.id)
      .eq('user_id', userId);

    pushNotice(`Lỗi cập nhật số dư: ${goalError.message}`);
    return;
  }

  setSavingsGoals((prev) =>
    prev.map((item) => item.id === goal.id ? updatedGoal : item)
  );

  setSavingsTransactions((prev) => [transaction, ...prev]);

  setTransactionForm({
    type: 'deposit',
    amount: '',
    note: '',
    transaction_date: new Date().toISOString().slice(0, 10),
  });

  pushNotice(
    transactionPayload.type === 'deposit'
      ? 'Đã nạp tiền tiết kiệm!'
      : 'Đã rút tiền tiết kiệm!'
  );
};
const deleteSavingsGoal = async (goal) => {
  const userId = session?.user?.id;

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  const { error } = await supabase
    .from('savings_goals')
    .delete()
    .eq('id', goal.id)
    .eq('user_id', userId);

  if (error) {
    pushNotice(`Lỗi xóa mục tiêu: ${error.message}`);
    return;
  }

  setSavingsGoals((prev) =>
    prev.filter((item) => item.id !== goal.id)
  );

  pushNotice('Đã xóa mục tiêu tiết kiệm!');
};
const savingsOverview = useMemo(() => {
  const totalSaved = savingsGoals.reduce(
    (sum, goal) => sum + Number(goal.saved_amount || 0),
    0
  );

  const totalTarget = savingsGoals.reduce(
    (sum, goal) => sum + Number(goal.target_amount || 0),
    0
  );

  return {
    totalGoals: savingsGoals.length,
    totalSaved,
    totalTarget,
    progress: totalTarget > 0
      ? Math.min(100, Math.round((totalSaved / totalTarget) * 100))
      : 0,
  };
}, [savingsGoals]);
const financialReport = useMemo(() => {
  const totalIncome = incomes.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );

  const totalExpense = expenses.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );

  const totalSaved = savingsGoals.reduce(
    (sum, goal) => sum + Number(goal.saved_amount || 0),
    0
  );

  return {
    totalIncome,
    totalExpense,
    totalSaved,
    balance: totalIncome - totalExpense,
    savingsRate: totalIncome > 0
      ? Math.round((totalSaved / totalIncome) * 100)
      : 0,
  };
}, [incomes, expenses, savingsGoals]);
const budgetStats = useMemo(() => {
  const currentMonth = selectedBudgetMonth;

  return budgets
    .filter((budget) =>
      (budget.budget_month || '').startsWith(currentMonth)
    )
    .map((budget) => {
      const spent = expenses
        .filter((expense) =>
          expense.category === budget.category &&
          (expense.spent_at || expense.date || '').startsWith(currentMonth)
        )
        .reduce(
          (sum, expense) => sum + Number(expense.amount || 0),
          0
        );

      const limit = Number(budget.monthly_limit || 0);
      const percent = limit > 0
        ? Math.round((spent / limit) * 100)
        : 0;

      return {
        ...budget,
        spent,
        remaining: limit - spent,
        percent,
        warning: percent >= 100
          ? 'danger'
          : percent >= 80
          ? 'warning'
          : 'normal',
      };
    });
}, [budgets, expenses, selectedBudgetMonth]);
const budgetOverview = useMemo(() => {
  const totalBudget = budgetStats.reduce(
    (sum, item) => sum + Number(item.monthly_limit || 0),
    0
  );

  const totalSpent = budgetStats.reduce(
    (sum, item) => sum + Number(item.spent || 0),
    0
  );

  return {
    totalBudget,
    totalSpent,
    remaining: totalBudget - totalSpent,
    percent: totalBudget > 0
      ? Math.round((totalSpent / totalBudget) * 100)
      : 0,
  };
}, [budgetStats]);
const savingsReminders = useMemo(() => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return savingsGoals.map((goal) => {
    const saved = Number(goal.saved_amount || 0);
    const target = Number(goal.target_amount || 0);
    const remaining = Math.max(0, target - saved);

    const deadline = goal.deadline
      ? new Date(`${goal.deadline}T00:00:00`)
      : null;

    const daysLeft = deadline
      ? Math.ceil((deadline - today) / (1000 * 60 * 60 * 24))
      : null;

    let message = '';
    let status = 'normal';

    if (target > 0 && saved >= target) {
      message = '🎉 Bạn đã hoàn thành mục tiêu!';
      status = 'success';
    } else if (daysLeft !== null && daysLeft < 0) {
      message = '⚠️ Mục tiêu đã quá hạn!';
      status = 'danger';
    } else if (daysLeft !== null && daysLeft <= 30) {
      message = `⏰ Chỉ còn ${daysLeft} ngày để hoàn thành!`;
      status = 'warning';
    } else if (remaining > 0) {
      message = `💰 Còn thiếu ¥${remaining.toLocaleString('ja-JP')}`;
    }

    return {
      id: goal.id,
      title: goal.title,
      message,
      status,
    };
  }).filter((item) => item.message);
}, [savingsGoals]);
const savingsMonthlyTrend = useMemo(() => {
  const months = Array.from({ length: 6 }, (_, i) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - i));

    const key = `${date.getFullYear()}-${String(
      date.getMonth() + 1
    ).padStart(2, '0')}`;

    const transactions = savingsTransactions.filter(
      (item) => (item.transaction_date || '').startsWith(key)
    );

    const deposits = transactions
      .filter((item) => item.type === 'deposit')
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    const withdrawals = transactions
      .filter((item) => item.type === 'withdraw')
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);

    return {
      month: `${date.getMonth() + 1}/${date.getFullYear()}`,
      deposits,
      withdrawals,
      net: deposits - withdrawals,
    };
  });

  return months;
}, [savingsTransactions]);
 const addExpense = async (e) => {
  e.preventDefault();

  const amount = Number(expenseForm.amount);
  const userId = session?.user?.id;

  if (!expenseForm.title.trim() || amount <= 0) {
    pushNotice('Vui lòng nhập tên và số tiền hợp lệ');
    return;
  }

  if (!userId) {
    pushNotice('Bạn chưa đăng nhập');
    return;
  }

  const payload = {
    user_id: userId,
    title: expenseForm.title.trim(),
    amount,
    category: expenseForm.category || 'Khác',
    spent_at: expenseForm.date || todayStr,
  };

  const { data, error } = await supabase
    .from('expenses')
    .insert(payload)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi lưu chi tiêu: ${error.message}`);
    return;
  }

  setExpenses((prev) => [data, ...prev]);

  setExpenseForm({
    title: '',
    amount: '',
    category: 'Ăn uống',
    date: todayStr,
  });

  pushNotice('Đã lưu chi tiêu thành công');
};
const updateExpense = async (e) => {
  e.preventDefault();

  if (!editingExpense) return;

  const amount = Number(expenseForm.amount);

  if (!expenseForm.title.trim() || !Number.isFinite(amount) || amount <= 0) {
    pushNotice('Vui lòng nhập tên và số tiền hợp lệ');
    return;
  }

  const { data, error } = await supabase
    .from('expenses')
    .update({
      title: expenseForm.title.trim(),
      amount,
      category: expenseForm.category || 'Khác',
      spent_at: expenseForm.date,
    })
    .eq('id', editingExpense.id)
    .eq('user_id', session.user.id)
    .select()
    .single();

  if (error) {
    pushNotice(`Lỗi cập nhật chi tiêu: ${error.message}`);
    return;
  }

  setExpenses((prev) =>
    prev.map((item) => item.id === data.id ? data : item)
  );

  setEditingExpense(null);
  setExpenseForm({
    title: '',
    amount: '',
    category: 'Ăn uống',
    date: todayStr,
  });

  pushNotice('Đã cập nhật chi tiêu thành công');
};
  const openNewEventModal = () => {
    setEditingEvent(null);
    setEventForm({
      title: '',
      event_date: selectedDate || todayStr,
      start_time: '',
      notes: '',
    });
    setEventModal(true);
  };

  const openEditEventModal = (ev) => {
    setEditingEvent(ev);
    setEventForm({
      title: ev.title || '',
      event_date: ev.event_date || selectedDate || todayStr,
      start_time: ev.start_time || '',
      notes: ev.notes || '',
    });
    setEventModal(true);
  };

  const saveEvent = async (e) => {
    e.preventDefault();
    if (!eventForm.title.trim()) {
      pushNotice('Vui lòng nhập tên sự kiện');
      return;
    }

    const userId = session?.user?.id;
    if (!userId) return;

    const payload = {
      title: eventForm.title.trim(),
      event_date: eventForm.event_date,
      start_time: eventForm.start_time || null,
      notes: eventForm.notes.trim(),
    };

    if (editingEvent) {
      const { data, error } = await supabase
        .from('events')
        .update(payload)
        .eq('id', editingEvent.id)
        .eq('created_by', userId)
        .select()
        .single();

      if (error) {
        pushNotice(`Lỗi cập nhật: ${error.message}`);
        return;
      }

      setEvents((prev) => prev.map((item) => (item.id === editingEvent.id ? data : item)));
      pushNotice('Đã cập nhật sự kiện');
    } else {
      const newEvent = {
        id: crypto.randomUUID(),
        created_by: userId,
        ...payload,
      };

      const { data, error } = await supabase
        .from('events')
        .insert(newEvent)
        .select()
        .single();

      if (error) {
        pushNotice(`Lỗi lưu sự kiện: ${error.message}`);
        return;
      }

      setEvents((prev) => [...prev, data]);
      pushNotice('Đã thêm sự kiện');
    }

    setEventModal(false);
    setEditingEvent(null);
  };

  const deleteEvent = async (id) => {
    const userId = session?.user?.id;
    if (!userId) return;

    const { error } = await supabase
      .from('events')
      .delete()
      .eq('id', id)
      .eq('created_by', userId);

    if (error) {
      pushNotice(`Lỗi xóa sự kiện: ${error.message}`);
      return;
    }

    setEvents((prev) => prev.filter((item) => item.id !== id));
    setEventModal(false);
    setEditingEvent(null);
    pushNotice('Đã xóa sự kiện');
  };

  const saveMilestone = async (e) => {
    e.preventDefault();
    if (!milestoneModal?.title?.trim()) return;
    const item = {
      id: milestoneModal.id || crypto.randomUUID(),
      title: milestoneModal.title.trim(),
      emoji: milestoneModal.emoji || '✨',
      startDate: milestoneModal.startDate || todayStr,
    };
    setMilestones((prev) => {
      const exists = prev.some((m) => m.id === item.id);
      return exists ? prev.map((m) => (m.id === item.id ? item : m)) : [...prev, item];
    });
    setMilestoneModal(null);
    pushNotice('Đã lưu mốc đếm ngày');

    if (session?.user?.id) {
      const { error } = await supabase.from('milestones').upsert({
        id: item.id,
        created_by: session.user.id,
        title: item.title,
        emoji: item.emoji,
        start_date: item.startDate,
      });
      if (error) pushNotice(`Lỗi lưu mốc: ${error.message}`);
    }
  };

  const deleteMilestone = async (id) => {
    setMilestones((prev) => prev.filter((m) => m.id !== id));
    setMilestoneModal(null);
    if (session?.user?.id) {
      await supabase.from('milestones').delete().eq('id', id);
    }
  };

 const cardSurface = dark
    ? 'bg-[#111522]/90 border-white/[0.08] shadow-[0_18px_50px_rgba(0,0,0,0.35)] backdrop-blur-2xl'
    : 'bg-white/85 border-white/80 shadow-lg shadow-slate-200/60 ring-1 ring-slate-200/60 backdrop-blur-xl';

  

if (authLoading || !splashMinimumDone) {
  return (
    <div className="splash-screen relative flex min-h-screen min-h-[100svh] w-full flex-col items-center justify-center overflow-hidden bg-[#070510] text-white">

      {/* Cosmic Background */}
     <div className="splash-stars pointer-events-none absolute -inset-1/2" />

      {/* Purple Glow */}
      <div className="splash-glow pointer-events-none absolute left-1/2 top-[30%] h-[450px] w-[450px] -translate-x-1/2 rounded-full" />

      {/* Rotating Halo */}
      <div className="splash-orbit pointer-events-none absolute left-1/2 top-[30%] h-[380px] w-[380px] -translate-x-1/2 rounded-full border border-violet-500/30" />

      {/* Main Content */}
      <div className="relative z-10 flex w-full flex-col items-center px-5">

        {/* Royal Cat */}
        <div className="relative flex items-center justify-center">
          <img
  src="/splash-cat.png"
  alt="KIÊN CT Royal Cat"
  className="splash-cat h-[43svh] max-h-[440px] w-auto max-w-[90vw] object-contain"
/>
        </div>

        {/* Brand */}
        <div className="mt-2 text-center">
          <h1 className="text-5xl font-black tracking-wider">
            KIÊN <span className="text-violet-400">CT</span>
          </h1>

          <div className="mx-auto mt-2 h-[2px] w-52 bg-gradient-to-r from-transparent via-amber-400 to-transparent" />

          <p className="mt-3 text-[11px] tracking-[0.4em] text-violet-200">
            YOUR PERSONAL LIFE OS
          </p>
        </div>

        {/* Loading */}
        <div className="mt-10 w-full max-w-[300px]">

          <div className="mb-3 flex items-center justify-center gap-3">
            <span className="animate-pulse text-sm font-semibold tracking-[0.25em] text-violet-300">
              ✦ ĐANG KHỞI TẠO ✦
            </span>
          </div>

          <div className="splash-progress-track h-3 overflow-hidden rounded-full border border-violet-400/40 bg-violet-950/70 p-[2px]">
            <div className="splash-progress-fill h-full rounded-full" />
          </div>

          <p className="mt-3 text-center text-[10px] tracking-[0.3em] text-violet-300/60">
            PREPARING YOUR WORKSPACE
          </p>
        </div>

        {/* Footer */}
        <p className="mt-10 text-center text-xs italic text-violet-200/70">
          Cùng KIÊN CT kiến tạo cuộc sống tốt đẹp hơn 💜
        </p>

         </div>
    </div>
  );
}


  if (!session) {
    return (
      <div className="relative min-h-screen w-full overflow-hidden flex items-center justify-center bg-slate-950 p-4">
        <div className="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-indigo-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-fuchsia-600/25 blur-3xl" />
        <form
          onSubmit={handleSignIn}
          className="relative z-10 w-full max-w-sm rounded-3xl border border-white/10 bg-white/10 p-7 text-white shadow-2xl backdrop-blur-2xl space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-lg font-bold shadow-lg shadow-indigo-500/30">
              K
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">
              KIÊN <span className="text-violet-400">CT</span>
             </h1>
              <p className="text-xs text-slate-300">Đăng nhập không gian cá nhân</p>
            </div>
          </div>

          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm text-white placeholder-slate-400 outline-none focus:border-indigo-400"
          />
          <input
            type="password"
            required
            placeholder="Mật khẩu"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm text-white placeholder-slate-400 outline-none focus:border-indigo-400"
          />
          {authError && <p className="text-xs text-rose-300">{authError}</p>}
          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 transition hover:brightness-110"
          >
            Vào workspace
          </button>
        </form>
      </div>
    );
  }

  const budgetPct = Math.min(100, Math.round((totalMonthSpend / Math.max(1, profile.monthlyBudget)) * 100));
  const barTone =
    budgetPct >= 100
      ? 'from-rose-500 to-red-500'
      : budgetPct >= 75
      ? 'from-amber-400 to-orange-500'
      : 'from-indigo-500 via-violet-500 to-fuchsia-500';

  const visibleTasks =
    taskFilter === 'attention'
      ? groupedTasks.attention
      : taskFilter === 'today'
      ? groupedTasks.today
      : taskFilter === 'upcoming'
      ? groupedTasks.upcoming
      : tasks.filter((t) => !isTaskDone(t));
const completedTasks = tasks.filter(isTaskDone).length;
const openTasks = tasks.length - completedTasks;

const taskCompletionPct = tasks.length
  ? Math.round(
      tasks.reduce((total, task) => total + Number(task.progress ?? 0), 0) /
        tasks.length
    )
  : 0;


  return (
    <div
      className={`relative min-h-screen w-full overflow-x-hidden pb-28 transition-colors duration-300 ${
        dark ? 'bg-[#090a10] text-slate-100' : 'bg-[#f4f6fb] text-slate-900'
      }`}
    >
      {/* Ambient gradient blobs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -top-28 -left-24 h-80 w-80 rounded-full blur-3xl ${
            dark ? 'bg-violet-600/20' : 'bg-indigo-300/35'
          }`}
        />
        <div
          className={`absolute top-12 -right-24 h-80 w-80 rounded-full blur-3xl ${
            dark ? 'bg-purple-600/15' : 'bg-pink-300/30'
          }`}
        />
        <div
          className={`absolute bottom-16 left-1/3 h-72 w-72 rounded-full blur-3xl ${
            dark ? 'bg-indigo-500/[0.07]' : 'bg-sky-200/40'
          }`}
        />
      </div>

      {/* Header */}
      <header
        className={`sticky top-0 z-20 border-b backdrop-blur-2xl ${
          dark
  ? 'border-white/[0.07] bg-[#090a10]/85 shadow-lg shadow-black/10'
  : 'border-white/70 bg-white/70'
        }`}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
           <div className="h-11 w-11 overflow-hidden rounded-2xl border border-amber-300/30 shadow-xl shadow-violet-500/30 ring-1 ring-violet-400/20">
               <img
                 src="/icon-192.png"
                 alt="KIÊN CT"
                   className="h-full w-full object-cover"
              />
             </div>
            <div>
              <div className="text-base font-bold tracking-tight">
              KIÊN <span className="text-violet-400">CT</span>
             </div>
              <div className={`text-[11px] ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                Personal Workspace
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
  <button
    type="button"
    onClick={() => setDark((d) => !d)}
    className={`group flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-semibold transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg ${
      dark
        ? 'border-violet-400/20 bg-violet-500/10 text-amber-300 shadow-violet-500/10 hover:bg-violet-500/20'
        : 'border-slate-200 bg-white/90 text-slate-700 shadow-slate-200/50 hover:bg-violet-50'
    }`}
    title="Đổi giao diện Sáng / Tối"
  >
    <span className="transition-transform duration-300 group-hover:rotate-12">
      {dark ? '☀️' : '🌙'}
    </span>
    <span>{dark ? 'Light' : 'Dark'}</span>
  </button>

  <button
    onClick={handleSignOut}
    className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
      dark
        ? 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
        : 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
    }`}
  >
    Đăng xuất
  </button>
</div>
        </div>
      </header>

      {/* Toast notice */}
      {notice && (
        <div className="fixed top-20 right-4 z-50 rounded-2xl bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-white shadow-2xl ring-1 ring-white/15 backdrop-blur-xl">
          ✨ {notice}
        </div>
      )}

      <main className="relative z-10 w-full px-4 py-5">
        {tab === 'overview' && (
          <div className="mx-auto max-w-5xl space-y-5">
            {/* Hero Welcome */}
            <section className="relative overflow-hidden rounded-[2rem] border border-violet-300/15 bg-gradient-to-br from-[#211638] via-[#171326] to-[#101522] p-6 text-white shadow-2xl shadow-violet-950/40">
              <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/15 blur-2xl" />
              <div className="pointer-events-none absolute -bottom-16 left-1/3 h-44 w-44 rounded-full bg-cyan-300/20 blur-2xl" />

              <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium backdrop-blur-md">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                    {todayStr}
                  </span>
                  <h1 className="mt-3 text-3xl font-bold tracking-tight">Xin chào, {profile.name} 👋</h1>
                  <p className="mt-1 text-sm text-indigo-100/90">
                    Sắp xếp gọn gàng công việc, chi tiêu và những cột mốc quan trọng.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:min-w-[290px]">
                  <div className="rounded-2xl border border-white/15 bg-white/[0.07] p-3.5 shadow-lg shadow-black/10 backdrop-blur-xl transition duration-300 hover:bg-white/[0.12]">
                    <div className="text-[11px] text-white/75">Tuổi hiện tại</div>
                    <div className="mt-1 text-xl font-bold">{ageInfo.years} tuổi</div>
                    <div className="text-[10px] text-white/75">
                      {ageInfo.months} tháng {ageInfo.days} ngày
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/15 bg-white/[0.07] p-3.5 shadow-lg shadow-black/10 backdrop-blur-xl transition duration-300 hover:bg-white/[0.12]">
                    <div className="text-[11px] text-white/75">Sinh nhật còn</div>
                    <div className="mt-1 text-xl font-bold">{ageInfo.daysToBirthday}d 🎂</div>
                    <div className="text-[10px] text-white/75">Đếm ngược</div>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick KPI Bento Row */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { icon: '📋', label: 'Tổng việc', value: tasks.length, accent: 'from-indigo-500/15 to-violet-500/5' },
                {
                  icon: '⏳',
                  label: 'Đang Làm',
                  value: tasks.filter((t) => !isTaskDone(t)).length,
                  accent: 'from-amber-500/15 to-orange-500/5',
                },
                {
                  icon: '✅',
                  label: 'Hoàn thành',
                  value: tasks.filter(isTaskDone).length,
                  accent: 'from-emerald-500/15 to-teal-500/5',
                },
                {
                  icon: '💴',
                  label: 'Chi tháng này',
                  value: `${profile.currency}${totalMonthSpend.toLocaleString()}`,
                  accent: 'from-fuchsia-500/15 to-pink-500/5',
                },
              ].map((stat) => (
                <div
  key={stat.label}
  onClick={() => {
    if (stat.label === 'Tổng việc') {
      openTaskList('all');
    } else if (stat.label === 'Đang Làm') {
      openTaskList('in_progress');
    } else if (stat.label === 'Hoàn thành') {
      openTaskList('done');
    } else if (stat.label === 'Chi tháng này') {
      setTab('finance');
    }
  }}
  className={`cursor-pointer rounded-3xl border bg-gradient-to-br p-4 transition duration-200 hover:-translate-y-0.5 ${cardSurface} ${stat.accent}`}
>
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/70 text-lg shadow-sm dark:bg-slate-800/80">
                    {stat.icon}
                  </div>
                  <p className={`mt-3 text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>{stat.label}</p>
                  <p className="mt-0.5 text-xl font-bold tracking-tight">{stat.value}</p>
                </div>
              ))}
            </section>
            {/* Task Progress */}
            <section className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold">Tiến độ công việc</h2>
                  <p className="text-xs text-slate-500">Theo dõi mức độ hoàn thành</p>
                </div>
                <span className="text-xl font-extrabold text-indigo-500">
                  {taskCompletionPct}%
                </span>
              </div>

              <div className={`h-3 overflow-hidden rounded-full ${dark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500 transition-all"
                  style={{ width: `${taskCompletionPct}%` }}
                />
              </div>

              <div className="flex justify-between text-xs text-slate-500">
                <span>✅ Hoàn thành: {completedTasks}</span>
                <span>⏳ Còn lại: {openTasks}</span>
              </div>
            </section>
            {/* Monthly Overview */}
<section className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
  <div>
    <h2 className="text-sm font-bold">📊 Tổng quan tháng này</h2>
    <p className="text-xs text-slate-500">
      Tháng {monthNum}/{yearNum}
    </p>
  </div>

  <div className="grid grid-cols-2 gap-3">
    <div className="rounded-2xl bg-indigo-500/10 p-3">
      <p className="text-xs text-slate-500">💰 Tổng chi tiêu</p>
      <p className="mt-2 text-lg font-extrabold">
        ¥{monthlyOverview.monthSpend.toLocaleString('ja-JP')}
      </p>
    </div>

    <div className="rounded-2xl bg-emerald-500/10 p-3">
      <p className="text-xs text-slate-500">🎯 Ngân sách</p>
      <p className="mt-2 text-lg font-extrabold">
        ¥{monthlyOverview.budget.toLocaleString('ja-JP')}
      </p>
    </div>

    <div className="rounded-2xl bg-sky-500/10 p-3">
      <p className="text-xs text-slate-500">✅ Công việc hoàn thành</p>
      <p className="mt-2 text-lg font-extrabold">
        {monthlyOverview.completedThisMonth}
      </p>
    </div>

    <div className="rounded-2xl bg-amber-500/10 p-3">
      <p className="text-xs text-slate-500">📅 Sự kiện tháng này</p>
      <p className="mt-2 text-lg font-extrabold">
        {monthlyOverview.eventsThisMonth}
      </p>
    </div>
  </div>

  <div className="space-y-2">
    <div className="flex justify-between text-xs">
      <span className="text-slate-500">Mức sử dụng ngân sách</span>
      <strong>{monthlyOverview.budgetPercent}%</strong>
    </div>

    <div className={`h-3 overflow-hidden rounded-full ${
      dark ? 'bg-slate-800' : 'bg-slate-200'
    }`}>
      <div
        className={`h-full rounded-full transition-all ${
          monthlyOverview.monthSpend > monthlyOverview.budget
            ? 'bg-red-500'
            : 'bg-indigo-500'
        }`}
        style={{ width: `${monthlyOverview.budgetPercent}%` }}
      />
    </div>

    <p className="text-xs text-slate-500">
      {monthlyOverview.budget > 0
        ? monthlyOverview.monthSpend > monthlyOverview.budget
          ? '⚠️ Bạn đã vượt ngân sách tháng này.'
          : `Còn lại ¥${(monthlyOverview.budget - monthlyOverview.monthSpend).toLocaleString('ja-JP')}`
        : 'Chưa thiết lập ngân sách.'}
    </p>
  </div>
</section>
            {/* Task Reminders */}
<section className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
  <div>
    <h2 className="text-sm font-bold">🔔 Nhắc nhở công việc</h2>
    <p className="text-xs text-slate-500">
      Theo dõi những công việc cần hoàn thành
    </p>
  </div>

  {taskReminders.overdue.length > 0 && (
    <div className="rounded-2xl bg-red-500/10 p-3">
      <p className="mb-2 text-sm font-bold text-red-500">
        🔴 Quá hạn ({taskReminders.overdue.length})
      </p>
      {taskReminders.overdue.slice(0, 3).map((task) => (
        <div key={task.id} className="py-1 text-sm">
          {task.title}
          <span className="ml-2 text-xs text-slate-500">
            Hạn: {task.due_date}
          </span>
        </div>
      ))}
    </div>
  )}

  {taskReminders.dueToday.length > 0 && (
    <div className="rounded-2xl bg-amber-500/10 p-3">
      <p className="mb-2 text-sm font-bold text-amber-600">
        🟡 Hạn hôm nay ({taskReminders.dueToday.length})
      </p>
      {taskReminders.dueToday.slice(0, 3).map((task) => (
        <div key={task.id} className="py-1 text-sm">
          {task.title}
        </div>
      ))}
    </div>
  )}

  {taskReminders.upcoming.length > 0 && (
    <div className="rounded-2xl bg-emerald-500/10 p-3">
      <p className="mb-2 text-sm font-bold text-emerald-600">
        🟢 Sắp đến hạn ({taskReminders.upcoming.length})
      </p>
      {taskReminders.upcoming.slice(0, 3).map((task) => (
        <div key={task.id} className="flex justify-between gap-2 py-1 text-sm">
          <span className="truncate">{task.title}</span>
          <span className="shrink-0 text-xs text-slate-500">
            {task.due_date}
          </span>
        </div>
      ))}
    </div>
  )}

  {taskReminders.overdue.length === 0 &&
    taskReminders.dueToday.length === 0 &&
    taskReminders.upcoming.length === 0 && (
      <p className="py-3 text-center text-xs text-slate-500">
        🎉 Bạn không có công việc nào cần nhắc nhở.
      </p>
    )}
</section>
            {/* Profile Card */}
            <section className={`rounded-3xl border p-5 ${cardSurface}`}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold tracking-tight">Hồ sơ cá nhân</h2>
                  <p className={`mt-0.5 text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Tên hiển thị, ngày sinh và hạn mức chi tiêu tháng
                  </p>
                </div>
                <button
                  onClick={() => (editingProfile ? saveProfile() : setEditingProfile(true))}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110"
                >
                  {editingProfile ? 'Lưu thay đổi' : 'Chỉnh sửa'}
                </button>
              </div>

              {editingProfile && (
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <input
                    value={profile.name}
                    onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Tên hiển thị"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500"
                  />
                  <input
                    type="date"
                    value={profile.birthDate}
                    onChange={(e) => setProfile((p) => ({ ...p, birthDate: e.target.value }))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500"
                  />
                  <input
                    type="number"
                    value={profile.monthlyBudget}
                    onChange={(e) => setProfile((p) => ({ ...p, monthlyBudget: Number(e.target.value) || 0 }))}
                    placeholder="Ngân sách tháng"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>
              )}
            </section>

            {/* Milestones */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold tracking-tight">Cột mốc đáng nhớ</h2>
                  <p className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Đếm ngày những hành trình quan trọng
                  </p>
                </div>
                <button
                  onClick={() => setMilestoneModal({ title: '', emoji: '✨', startDate: todayStr })}
                  className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-600 dark:bg-indigo-600"
                >
                  + Thêm mốc
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {milestones.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMilestoneModal(m)}
                    className={`group rounded-3xl border p-4 text-left transition duration-200 hover:-translate-y-1 ${cardSurface}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-2xl transition group-hover:scale-110">{m.emoji}</span>
                      <span className="rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-500">
                        {m.startDate}
                      </span>
                    </div>
                    <div className={`mt-3 text-xs font-medium ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {m.title}
                    </div>
                    <div className="mt-1 bg-gradient-to-r from-indigo-500 to-fuchsia-500 bg-clip-text text-3xl font-extrabold text-transparent">
                      {daysSince(m.startDate).toLocaleString()}
                    </div>
                    <div className={`text-[10px] ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                      ngày đã trôi qua
                    </div>
                  </button>
                ))}
              </div>
            </section>
            {/* Upcoming Events */}
            <section className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold">📅 Sự kiện sắp tới</h2>
                  <p className="text-xs text-slate-500">Những lịch trình gần nhất của bạn</p>
                </div>
                <button
                  onClick={() => setTab('schedule')}
                  className="text-xs font-semibold text-indigo-500 hover:underline"
                >
                  Xem lịch →
                </button>
              </div>

              {upcomingEvents.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-500">
                  Chưa có sự kiện sắp tới. Hãy thêm lịch trình nhé!
                </p>
              ) : (
                <div className="divide-y divide-slate-500/10">
                  {upcomingEvents.map((ev) => (
                    <button
                      key={ev.id}
                      onClick={() => {
                        setSelectedDate(ev.event_date);
                        setCalendarMonth(new Date(`${ev.event_date}T00:00:00`));
                        setTab('schedule');
                      }}
                      className="flex w-full items-center justify-between gap-3 py-3 text-left"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{ev.title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {ev.event_date} · {ev.start_time || 'Cả ngày'}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-xl bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-500">
                        Xem →
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
            {/* Recent Activities */}
<section className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
  <div>
    <h2 className="text-sm font-bold">🔔 Hoạt động gần đây</h2>
    <p className="text-xs text-slate-500">
      Những hoạt động mới nhất của bạn
    </p>
  </div>

  {recentActivities.length === 0 ? (
    <p className="py-3 text-center text-xs text-slate-500">
      Chưa có hoạt động nào.
    </p>
  ) : (
    <div className="divide-y divide-slate-500/10">
      {recentActivities.map((item) => (
        <div
          key={item.id}
          className="flex items-center gap-3 py-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-lg">
            {item.icon}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {item.title}
            </p>
            <p className="text-xs text-slate-500">
              {item.description}
            </p>
          </div>

          <span className="shrink-0 text-xs text-slate-400">
            {new Date(item.createdAt).toLocaleDateString('vi-VN')}
          </span>
        </div>
      ))}
    </div>
  )}
</section>
            {/* Weekly Finance */}
            <section className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold tracking-tight">Chi tiêu theo tuần</h2>
                  <p className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Nhấn vào từng tuần để lọc chi tiết khoản chi
                  </p>
                </div>
                <button onClick={() => setTab('finance')} className="text-xs font-semibold text-indigo-500 hover:underline">
                  Quản lý →
                </button>
              </div>

              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>Đã sử dụng</p>
                  <p className="text-3xl font-extrabold tracking-tight">
                    {profile.currency}{totalMonthSpend.toLocaleString()}
                  </p>
                </div>
                <div className="text-right">
                  <p className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>Ngân sách</p>
                  <p className="text-sm font-semibold">
                    {profile.currency}{Number(profile.monthlyBudget).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className={`h-3 overflow-hidden rounded-full ${dark ? 'bg-slate-800' : 'bg-slate-200/80'}`}>
                <div
                  className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${barTone}`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>

              <div className="flex justify-between text-xs">
                <span className={dark ? 'text-slate-400' : 'text-slate-500'}>Đã dùng {budgetPct}%</span>
                <span className={budgetPct >= 100 ? 'font-semibold text-rose-500' : 'font-semibold text-emerald-500'}>
                  {budgetPct >= 100
                    ? 'Đã vượt ngân sách'
                    : `Còn ${profile.currency}${Math.max(0, Number(profile.monthlyBudget) - totalMonthSpend).toLocaleString()}`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {weekTotals.map((w) => {
                  const active = selectedWeek === w.id;
                  return (
                    <button
                      key={w.id}
                      onClick={() => setSelectedWeek(active ? null : w.id)}
                      className={`rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-indigo-500 bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25'
                          : dark
                          ? 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                          : 'border-slate-200/80 bg-slate-50/80 hover:border-indigo-300'
                      }`}
                    >
                      <p className="text-xs font-semibold">{w.label}</p>
                      <p className={`text-[10px] ${active ? 'text-indigo-100' : 'text-slate-500'}`}>{w.range}</p>
                      <p className="mt-1.5 text-sm font-bold">
                        {profile.currency}{w.total.toLocaleString()}
                      </p>
                    </button>
                  );
                })}
              </div>

              {selectedWeek && (
                <div className={`border-t pt-3 ${dark ? 'border-slate-800' : 'border-slate-200/80'}`}>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-500">
                    Chi tiết tuần {selectedWeek}
                  </h3>
                  {filteredExpenses.length === 0 ? (
                    <p className="text-xs text-slate-500">Không có khoản chi trong tuần này.</p>
                  ) : (
                    filteredExpenses.map((e) => (
                      <div key={e.id} className="flex justify-between gap-3 border-b border-slate-500/10 py-2 text-xs">
                        <div>
                          <p className="font-semibold">{e.title}</p>
                          <p className="text-slate-500">{e.category} · {e.spent_at || e.date}</p>
                        </div>
                        <span className="font-bold text-rose-500">
                          -{profile.currency}{Number(e.amount).toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>

            {/* Tasks */}
            <section className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold tracking-tight">Công việc ưu tiên</h2>
                  <p className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Phân loại nhanh theo mức độ khẩn cấp
                  </p>
                </div>
                <button onClick={() => setTab('tasks')} className="text-xs font-semibold text-indigo-500 hover:underline">
                  Tất cả →
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[
                  {
                    key: 'attention',
                    label: 'Chú ý hạn',
                    count: groupedTasks.attention.length,
                    cls: dark ? 'bg-rose-500/15 text-rose-300 border-rose-500/20' : 'bg-rose-50 text-rose-600 border-rose-200',
                  },
                  {
                    key: 'today',
                    label: 'Hôm nay',
                    count: groupedTasks.today.length,
                    cls: dark ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/20' : 'bg-indigo-50 text-indigo-600 border-indigo-200',
                  },
                  {
                    key: 'upcoming',
                    label: 'Sắp tới',
                    count: groupedTasks.upcoming.length,
                    cls: dark ? 'bg-amber-500/15 text-amber-300 border-amber-500/20' : 'bg-amber-50 text-amber-700 border-amber-200',
                  },
                ].map((item) => (
                  <button
                    key={item.key}
                    onClick={() => setTaskFilter(taskFilter === item.key ? 'all' : item.key)}
                    className={`rounded-2xl border p-3 text-left transition ${item.cls} ${
                      taskFilter === item.key ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                    }`}
                  >
                    <p className="text-[11px] font-medium">{item.label}</p>
                    <p className="mt-1 text-2xl font-extrabold">{item.count}</p>
                  </button>
                ))}
              </div>

              <div className="divide-y divide-slate-500/10">
                {visibleTasks.length === 0 ? (
                  <p className="py-5 text-center text-xs text-slate-500">Không có công việc trong nhóm này.</p>
                ) : (
                  visibleTasks.slice(0, 5).map((t) => (
                    <div key={t.id} className="flex items-start justify-between gap-3 py-3">
                      <label className="flex min-w-0 cursor-pointer items-start gap-3 text-sm">
                        <input
                          type="checkbox"
                          checked={isTaskDone(t)}
                          onChange={() => toggleTask(t)}
                          className="mt-1 h-4 w-4 rounded accent-indigo-600"
                        />
                        <div className="min-w-0 flex-1 space-y-2">
  <p className="font-semibold">{t.title}</p>

  <p className="text-[11px] text-slate-500">
    Hạn: {t.due_date || 'Chưa đặt'}
  </p>

  <div className="flex items-center gap-2">
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
      <div
        className={`h-full rounded-full transition-all duration-500 ${
          t.status === 'done'
            ? 'bg-emerald-500'
            : t.status === 'in_progress'
              ? 'bg-blue-500'
              : 'bg-slate-400'
        }`}
        style={{
  width: `${t.progress ?? 0}%`,
}}
      />
    </div>

    <span className="text-[10px] font-semibold text-slate-500">
  {t.progress ?? 0}%
</span>
  </div>
</div>
                      </label>
                     <span
  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
    t.priority === 'high'
      ? 'bg-red-500/10 text-red-500'
      : t.priority === 'medium'
        ? 'bg-amber-500/10 text-amber-500'
        : 'bg-emerald-500/10 text-emerald-500'
  }`}
>
  {t.priority === 'high'
    ? '🔴 Ưu tiên cao'
    : t.priority === 'medium'
      ? '🟡 Trung bình'
      : '🟢 Ưu tiên thấp'}
</span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {tab === 'stats' && (
          <div className="mx-auto max-w-5xl">
            <div className={`mb-4 rounded-3xl border p-5 ${cardSurface}`}>
  <h2 className="mb-4 text-sm font-bold">
    📊 Báo cáo tài chính tổng hợp
  </h2>

  <div className="grid grid-cols-2 gap-3">
    <div className="rounded-2xl bg-emerald-50 p-3">
      <p className="text-xs text-emerald-700">💰 Tổng thu nhập</p>
      <p className="mt-1 text-lg font-bold text-emerald-700">
        ¥{financialReport.totalIncome.toLocaleString('ja-JP')}
      </p>
    </div>

    <div className="rounded-2xl bg-rose-50 p-3">
      <p className="text-xs text-rose-700">💸 Tổng chi tiêu</p>
      <p className="mt-1 text-lg font-bold text-rose-700">
        ¥{financialReport.totalExpense.toLocaleString('ja-JP')}
      </p>
    </div>

    <div className="rounded-2xl bg-indigo-50 p-3">
      <p className="text-xs text-indigo-700">🎯 Đã tiết kiệm</p>
      <p className="mt-1 text-lg font-bold text-indigo-700">
        ¥{financialReport.totalSaved.toLocaleString('ja-JP')}
      </p>
    </div>

    <div className="rounded-2xl bg-amber-50 p-3">
      <p className="text-xs text-amber-700">📈 Tỷ lệ tiết kiệm</p>
      <p className="mt-1 text-lg font-bold text-amber-700">
        {financialReport.savingsRate}%
      </p>
    </div>
  </div>

  <div className="mt-3 rounded-2xl bg-slate-100 p-4">
    <p className="text-xs text-slate-500">💵 Chênh lệch thu - chi</p>
    <p className="mt-1 text-xl font-bold text-slate-800">
      ¥{financialReport.balance.toLocaleString('ja-JP')}
    </p>
  </div>
</div>
<div className={`mb-4 rounded-2xl border p-4 ${cardSurface}`}>
  <label className="mb-2 block text-sm font-bold">
    📅 Chọn tháng thống kê
  </label>

  <input
    type="month"
    value={selectedStatsMonth}
    onChange={(e) => {
      setSelectedStatsMonth(e.target.value);
      setSelectedWeek(null);
    }}
    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
  />
</div>

<div className={`mb-4 rounded-2xl border p-5 ${cardSurface}`}>
  <h3 className="mb-1 text-sm font-bold">
    📈 So sánh với tháng trước
  </h3>
  <p className="mb-4 text-xs text-slate-500">
    So sánh tháng {selectedStatsMonth} với tháng {previousMonthKey}
  </p>

  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <div className="rounded-xl bg-slate-500/5 p-3">
      <p className="text-xs text-slate-500">💰 Thu nhập</p>
      <p className="mt-1 text-lg font-bold">
        {incomeChange === null
          ? 'Chưa có dữ liệu tháng trước'
          : `${incomeChange > 0 ? '+' : ''}${incomeChange}%`}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Tháng trước: {profile.currency}{previousMonthIncome.toLocaleString()}
      </p>
    </div>

    <div className="rounded-xl bg-slate-500/5 p-3">
      <p className="text-xs text-slate-500">💸 Chi tiêu</p>
      <p className={`mt-1 text-lg font-bold ${
        expenseChange === null
          ? 'text-slate-500'
          : expenseChange > 0
            ? 'text-rose-500'
            : expenseChange < 0
              ? 'text-emerald-500'
              : 'text-slate-500'
      }`}>
        {expenseChange === null
          ? 'Chưa có dữ liệu tháng trước'
          : `${expenseChange > 0 ? '+' : ''}${expenseChange}%`}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Tháng trước: {profile.currency}{previousMonthSpend.toLocaleString()}
      </p>
    </div>
  </div>
</div>

<div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
  <div className={`rounded-2xl border p-4 ${cardSurface}`}>
    <p className="text-xs text-slate-500">💰 Thu nhập tháng</p>
    <p className="mt-2 text-xl font-bold text-emerald-500">
      {profile.currency}{totalMonthIncome.toLocaleString()}
    </p>
  </div>

  <div className={`rounded-2xl border p-4 ${cardSurface}`}>
    <p className="text-xs text-slate-500">💸 Chi tiêu tháng</p>
    <p className="mt-2 text-xl font-bold text-rose-500">
      {profile.currency}{totalMonthSpend.toLocaleString()}
    </p>
  </div>

  <div className={`rounded-2xl border p-4 ${cardSurface}`}>
    <p className="text-xs text-slate-500">📊 Số dư tháng</p>
    <p className={`mt-2 text-xl font-bold ${monthlyBalance >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
      {profile.currency}{monthlyBalance.toLocaleString()}
    </p>
  </div>
</div>

<div className={`rounded-2xl border p-5 ${cardSurface}`}>
  <div className="flex items-center justify-between gap-2">
    <h3 className="text-sm font-bold">📊 Tỷ lệ chi tiêu / thu nhập</h3>
    <span className={`text-sm font-bold ${
      spendingRate > 100 ? 'text-rose-500' : 'text-indigo-500'
    }`}>
      {spendingRate}%
    </span>
  </div>

  <div className={`mt-4 h-3 overflow-hidden rounded-full ${
    dark ? 'bg-slate-700' : 'bg-slate-200'
  }`}>
    <div
      className={`h-full rounded-full transition-all duration-500 ${
        spendingRate > 100 ? 'bg-rose-500' : 'bg-indigo-500'
      }`}
      style={{ width: `${Math.min(spendingRate, 100)}%` }}
    />
  </div>

  <p className="mt-3 text-xs text-slate-500">
    {totalMonthIncome === 0
      ? 'Chưa có thu nhập trong tháng này.'
      : spendingRate > 100
        ? '⚠️ Chi tiêu đã vượt quá thu nhập.'
        : `Bạn đã sử dụng ${spendingRate}% thu nhập tháng này.`}
  </p>
</div>

<div className={`rounded-2xl border p-5 ${cardSurface}`}>
  <h3 className="text-sm font-bold">
    📊 Thu nhập và chi tiêu theo tuần
  </h3>

  <div className="mt-5 grid grid-cols-5 gap-2">
    {weeklyIncomeTotals.map((incomeWeek, index) => {
      const expenseWeek = weekTotals[index];
      const maxValue = Math.max(
        1,
        ...weeklyIncomeTotals.map((w) => w.total),
        ...weekTotals.map((w) => w.total)
      );

      return (
        <div key={incomeWeek.id} className="flex min-w-0 flex-col items-center gap-2">
          <div className="flex h-36 w-full items-end justify-center gap-1">
            <div
              title={`Thu nhập: ${incomeWeek.total.toLocaleString()}`}
              className="w-4 rounded-t-md bg-emerald-500"
              style={{
                height: `${incomeWeek.total > 0 ? Math.max(3, incomeWeek.total / maxValue * 100) : 0}%`,
              }}
            />
            <div
              title={`Chi tiêu: ${(expenseWeek?.total || 0).toLocaleString()}`}
              className="w-4 rounded-t-md bg-rose-500"
              style={{
                height: `${expenseWeek?.total > 0 ? Math.max(3, expenseWeek.total / maxValue * 100) : 0}%`,
              }}
            />
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {incomeWeek.label}
          </span>
        </div>
      );
    })}
  </div>

  <div className="mt-4 flex justify-center gap-5 text-xs">
    <span className="flex items-center gap-2">
      <span className="h-3 w-3 rounded-sm bg-emerald-500" />
      Thu nhập
    </span>
    <span className="flex items-center gap-2">
      <span className="h-3 w-3 rounded-sm bg-rose-500" />
      Chi tiêu
    </span>
  </div>
</div>

            <section className={`rounded-3xl border p-5 space-y-5 ${cardSurface}`}>
              <div className={`mb-4 rounded-2xl border p-5 ${cardSurface}`}>
  <h3 className="mb-1 text-sm font-bold">
    📈 Xu hướng tài chính 6 tháng
  </h3>
  <p className="mb-5 text-xs text-slate-500">
    So sánh thu nhập và chi tiêu theo tháng
  </p>
<div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
  <div className="rounded-xl bg-emerald-500/10 p-3">
    <p className="text-xs text-emerald-600">💰 Tổng thu nhập</p>
    <p className="mt-1 text-lg font-bold text-emerald-600">
      ¥{sixMonthSummary.income.toLocaleString()}
    </p>
  </div>

  <div className="rounded-xl bg-rose-500/10 p-3">
    <p className="text-xs text-rose-500">💸 Tổng chi tiêu</p>
    <p className="mt-1 text-lg font-bold text-rose-500">
      ¥{sixMonthSummary.expense.toLocaleString()}
    </p>
  </div>

  <div className="rounded-xl bg-indigo-500/10 p-3">
    <p className="text-xs text-indigo-600">💎 Số dư</p>
    <p className={`mt-1 text-lg font-bold ${
      sixMonthSummary.balance >= 0
        ? 'text-indigo-600'
        : 'text-rose-500'
    }`}>
      ¥{sixMonthSummary.balance.toLocaleString()}
    </p>
  </div>
</div>
  <div className="space-y-4">
    {sixMonthTrend.map((item) => {
      const maxValue = Math.max(
        ...sixMonthTrend.map((x) => Math.max(x.income, x.expense)),
        1
      );

      return (
        <div key={item.month}>
          <p className="mb-2 text-xs font-semibold text-slate-600">
            {item.month}
          </p>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-16 text-xs text-emerald-600">Thu nhập</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{
                    width: `${(item.income / maxValue) * 100}%`,
                  }}
                />
              </div>
              <span className="w-20 text-right text-xs font-medium">
                ¥{item.income.toLocaleString()}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-16 text-xs text-rose-500">Chi tiêu</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-rose-500"
                  style={{
                    width: `${(item.expense / maxValue) * 100}%`,
                  }}
                />
              </div>
              <span className="w-20 text-right text-xs font-medium">
                ¥{item.expense.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      );
    })}
  </div>
</div>
              <h2 className="text-base font-bold tracking-tight">Thống kê chi tiêu tháng</h2>
              <div className="space-y-3">
                {weekTotals.map((w) => {
                  const maxVal = Math.max(1, ...weekTotals.map((x) => x.total));
                  return (
                    <div key={w.id} className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{w.label} ({w.range})</span>
                        <span className="font-bold">{profile.currency}{w.total.toLocaleString()}</span>
                      </div>
                      <div className={`h-2.5 overflow-hidden rounded-full ${dark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500"
                          style={{ width: `${Math.round((w.total / maxVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="border-t border-slate-500/15 pt-4 space-y-2.5">
                <h3 className="text-sm font-bold">Theo danh mục</h3>
                {categoryStats.length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có dữ liệu chi tiêu tháng này.</p>
                ) : (
                  categoryStats.map(([cat, val]) => (
                    <div key={cat} className="flex items-center justify-between rounded-xl bg-slate-500/5 px-3 py-2 text-xs">
                      <span className="font-medium">{cat}</span>
                      <span className="font-bold">{profile.currency}{val.toLocaleString()}</span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {tab === 'tasks' && (
          <div className="mx-auto max-w-5xl space-y-4">
            <form
  id="task-form"
  onSubmit={editingTask ? updateTask : addTask}
  className={`rounded-3xl border p-5 space-y-3 ${cardSurface}`}
>
              <h2 className="text-sm font-bold">Thêm việc cần làm</h2>
              <input
                value={taskForm.title}
                onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Tên công việc"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
              />
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="date"
                  value={taskForm.startDate}
                  onChange={(e) => setTaskForm((f) => ({ ...f, startDate: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                />
                <input
                  type="date"
                  value={taskForm.dueDate}
                  onChange={(e) => setTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                />
                <select
                  value={taskForm.priority}
onChange={(e) => setTaskForm((f) => ({ ...f, priority: e.target.value }))}
className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
>
  <option value="high">Cao</option>
  <option value="medium">Trung bình</option>
  <option value="low">Thấp</option>
</select>
              </div>
              <input
                value={taskForm.note}
                onChange={(e) => setTaskForm((f) => ({ ...f, note: e.target.value }))}
                placeholder="Ghi chú ngắn (tùy chọn)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
              />
{editingTask && (
  <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
    <div className="flex items-center justify-between">
      <label className="text-sm font-bold text-indigo-900">
        🎯 Tiến độ công việc
      </label>
      <span className="font-bold text-indigo-600">
        {editingTask.progress ?? 0}%
      </span>
    </div>

    <input
      type="range"
      min="0"
      max="100"
      step="5"
      value={editingTask.progress ?? 0}
      onChange={(e) =>
        setEditingTask((prev) => ({
          ...prev,
          progress: Number(e.target.value),
        }))
      }
      className="w-full cursor-pointer accent-indigo-600"
    />
  </div>
)}
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20"
              >
                {editingTask ? 'Cập nhật công việc' : 'Lưu công việc'}
              </button>
            </form>
<div className="relative">
  <input
    type="text"
    value={taskSearch}
    onChange={(e) => setTaskSearch(e.target.value)}
    placeholder="🔍 Tìm kiếm công việc..."
    className={`w-full rounded-2xl border px-4 py-3 text-sm outline-none ${
      dark
        ? 'border-slate-700 bg-slate-800 text-white placeholder:text-slate-400'
        : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400'
    }`}
  />
  {taskSearch && (
    <button
      type="button"
      onClick={() => setTaskSearch('')}
      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400"
    >
      ✕
    </button>
  )}
</div>
<div className="flex flex-wrap gap-2">
  {[
    { value: 'all', label: 'Tất cả' },
    { value: 'todo', label: 'Chưa làm' },
    { value: 'in_progress', label: 'Đang làm' },
    { value: 'done', label: 'Hoàn thành' },
  ].map((filter) => (
    <button
      key={filter.value}
      type="button"
      onClick={() => setTaskStatusFilter(filter.value)}
      className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
        taskStatusFilter === filter.value
          ? 'bg-indigo-500 text-white'
          : dark
            ? 'bg-slate-800 text-slate-300'
            : 'bg-slate-100 text-slate-600'
      }`}
    >
      {filter.label}
    </button>
  ))}
</div>
            <div className={`rounded-3xl border p-5 divide-y divide-slate-500/10 ${cardSurface}`}>
              {tasks.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có công việc nào.</p>
              ) : (
               tasks
  .filter((t) =>
    (t.title || '').toLowerCase().includes(taskSearch.trim().toLowerCase())
  )
  .filter((t) => {
    if (taskStatusFilter === 'all') return true;
    if (taskStatusFilter === 'done') return isTaskDone(t);
    if (taskStatusFilter === 'todo') return !isTaskDone(t);
    if (taskStatusFilter === 'in_progress') return t.status === 'in_progress';
    return true;
  })
  .map((t) => (
  <div key={t.id} className="flex items-center justify-between gap-3 py-3 text-sm">
    <label className="flex min-w-0 cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        checked={isTaskDone(t)}
        onChange={() => toggleTask(t)}
        className="h-4 w-4 shrink-0 accent-indigo-600"
      />
      <span className={`truncate ${isTaskDone(t) ? 'line-through text-slate-400' : 'font-medium'}`}>
        {t.title}
      </span>
    </label>

    <div className="flex shrink-0 items-center gap-2">
  <span
    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
      t.priority === 'high'
        ? 'bg-red-500/10 text-red-500'
        : t.priority === 'medium'
          ? 'bg-amber-500/10 text-amber-500'
          : 'bg-emerald-500/10 text-emerald-500'
    }`}
  >
    {t.priority === 'high'
      ? '🔴 Cao'
      : t.priority === 'medium'
        ? '🟡 Trung bình'
        : '🟢 Thấp'}
  </span>
<span
  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
    t.status === 'done'
      ? 'bg-emerald-500/10 text-emerald-500'
      : t.status === 'in_progress'
        ? 'bg-blue-500/10 text-blue-500'
        : 'bg-slate-500/10 text-slate-500'
  }`}
>
  {t.status === 'done'
    ? 'Hoàn thành'
    : t.status === 'in_progress'
      ? 'Đang làm'
      : 'Chưa làm'}
</span>
  <span className="text-xs text-slate-500">{t.due_date}</span>
      <button
        type="button"
        onClick={() => {
  startEditTask(t);
  pushNotice('Đang chỉnh sửa: ' + t.title);
}}
        className="rounded-lg bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-500 hover:bg-indigo-500/20"
      >
        ✏️ Sửa
      </button>
      <button
  type="button"
  onClick={() => deleteTask(t)}
  className="rounded-lg bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/20"
>
  🗑️ Xóa
</button>
    </div>
  </div>
))
              )}
            </div>
          </div>
        )}

{tab === 'finance' && (
  <div className="mx-auto max-w-5xl space-y-4">
    {savingsReminders.length > 0 && (
      <div className={`rounded-2xl border p-4 space-y-3 ${cardSurface}`}>
        <h2 className="text-sm font-bold">
          🔔 Nhắc nhở tiết kiệm
        </h2>

        {savingsReminders.map((item) => (
          <div
            key={item.id}
            className={`rounded-xl border p-3 ${
              item.status === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : item.status === 'danger'
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : item.status === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-700'
                : 'border-indigo-200 bg-indigo-50 text-indigo-700'
            }`}
          >
            <p className="text-sm font-semibold">{item.title}</p>
            <p className="mt-1 text-xs">{item.message}</p>
          </div>
        ))}
      </div>
    )}

    <form
      onSubmit={editingIncome ? updateIncome : addIncome}
      className={`rounded-3xl border p-5 space-y-3 ${cardSurface}`}
    >
      <h2 id="income-form" className="text-sm font-bold">
  💰 Ghi thu nhập
</h2>

      <input
        value={incomeForm.title}
        onChange={(e) =>
          setIncomeForm((f) => ({ ...f, title: e.target.value }))
        }
        placeholder="Nguồn thu nhập"
        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
      />

      <div className="grid grid-cols-3 gap-2.5">
        <input
          type="number"
          min="1"
          value={incomeForm.amount}
          onChange={(e) =>
            setIncomeForm((f) => ({ ...f, amount: e.target.value }))
          }
          placeholder="Số tiền"
          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
        />

        <input
          value={incomeForm.category}
          onChange={(e) =>
            setIncomeForm((f) => ({ ...f, category: e.target.value }))
          }
          placeholder="Danh mục"
          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
        />

        <input
          type="date"
          value={incomeForm.date}
          onChange={(e) =>
            setIncomeForm((f) => ({ ...f, date: e.target.value }))
          }
          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
        />
      </div>

      <button
        type="submit"
        className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 py-2.5 text-sm font-semibold text-white shadow-lg"
      >
        {editingIncome ? 'Lưu thay đổi' : '+ Thêm thu nhập'}
      </button>
      {editingIncome && (
  <button
    type="button"
    onClick={() => {
      setEditingIncome(null);
      setIncomeForm({
        title: '',
        amount: '',
        category: 'Lương',
        date: todayStr,
      });
    }}
    className="w-full rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600"
  >
    Hủy chỉnh sửa
  </button>
)}
    </form>

    <form
  onSubmit={editingExpense ? updateExpense : addExpense}
      className={`rounded-3xl border p-5 space-y-3 ${cardSurface}`}
    >
      <h2 id="expense-form" className="text-sm font-bold">
        Ghi chi tiêu
      </h2>

      <input
        value={expenseForm.title}
        onChange={(e) =>
          setExpenseForm((f) => ({ ...f, title: e.target.value }))
        }
        placeholder="Khoản chi"
        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
      />

      <div className="grid grid-cols-3 gap-2.5">
        <input
          type="number"
          value={expenseForm.amount}
          onChange={(e) =>
            setExpenseForm((f) => ({ ...f, amount: e.target.value }))
          }
          placeholder="Số tiền"
          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
        />

        <input
          value={expenseForm.category}
          onChange={(e) =>
            setExpenseForm((f) => ({ ...f, category: e.target.value }))
          }
          placeholder="Danh mục"
          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
        />

        <input
          type="date"
          value={expenseForm.date}
          onChange={(e) =>
            setExpenseForm((f) => ({ ...f, date: e.target.value }))
          }
          className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
        />
      </div>

      <button
        type="submit"
        className="w-full rounded-xl bg-gradient-to-r from-slate-900 to-indigo-900 py-2.5 text-sm font-semibold text-white shadow-lg"
      >
        {editingExpense ? 'Lưu thay đổi' : '+ Thêm chi tiêu'}
      </button>
      {editingExpense && (
  <button
    type="button"
    onClick={() => {
      setEditingExpense(null);
      setExpenseForm({
        title: '',
        amount: '',
        category: 'Ăn uống',
        date: todayStr,
      });
    }}
    className="w-full rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-600"
  >
    Hủy chỉnh sửa
  </button>
)}
    </form>

    {/* MỤC TIÊU TIẾT KIỆM */}
    <div className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-indigo-500/10 p-3">
          <p className="text-xs text-indigo-500">🎯 Tổng mục tiêu</p>
          <p className="mt-1 text-xl font-bold">
            {savingsOverview.totalGoals}
          </p>
        </div>

        <div className="rounded-xl bg-emerald-500/10 p-3">
          <p className="text-xs text-emerald-600">💰 Đã tiết kiệm</p>
          <p className="mt-1 text-lg font-bold text-emerald-600">
            {profile.currency}{savingsOverview.totalSaved.toLocaleString()}
          </p>
        </div>

        <div className="rounded-xl bg-rose-500/10 p-3">
          <p className="text-xs text-rose-500">🏁 Tổng cần đạt</p>
          <p className="mt-1 text-lg font-bold text-rose-500">
            {profile.currency}{savingsOverview.totalTarget.toLocaleString()}
          </p>
        </div>

        <div className="rounded-xl bg-violet-500/10 p-3">
          <p className="text-xs text-violet-500">📈 Hoàn thành chung</p>
          <p className="mt-1 text-xl font-bold text-violet-600">
            {savingsOverview.progress}%
          </p>
        </div>
      </div>

      <div className="h-3 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
          style={{ width: `${savingsOverview.progress}%` }}
        />
      </div>

      <h2 className="text-sm font-bold">🎯 Mục tiêu tiết kiệm</h2>

      <form onSubmit={addSavingsGoal} className="space-y-3">
        <input
          value={savingsForm.title}
          onChange={(e) =>
            setSavingsForm((f) => ({ ...f, title: e.target.value }))
          }
          placeholder="Ví dụ: Mua xe, du lịch..."
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
        />

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min="1"
            value={savingsForm.target_amount}
            onChange={(e) =>
              setSavingsForm((f) => ({ ...f, target_amount: e.target.value }))
            }
            placeholder="Số tiền mục tiêu"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
          />

          <input
            type="number"
            min="0"
            value={savingsForm.saved_amount}
            onChange={(e) =>
              setSavingsForm((f) => ({ ...f, saved_amount: e.target.value }))
            }
            placeholder="Đã tiết kiệm"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
          />
        </div>

        <input
          type="date"
          value={savingsForm.deadline}
          onChange={(e) =>
            setSavingsForm((f) => ({ ...f, deadline: e.target.value }))
          }
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
        />

        <button
          type="submit"
          className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-sm font-semibold text-white"
        >
          + Tạo mục tiêu tiết kiệm
        </button>
      </form>

      <div className="space-y-3">
        {savingsGoals.length === 0 ? (
          <p className="text-xs text-slate-500">
            Chưa có mục tiêu tiết kiệm nào.
          </p>
        ) : (
          savingsGoals.map((goal) => {
            const percent = Math.min(
              100,
              Math.round(
                (Number(goal.saved_amount) / Number(goal.target_amount)) * 100
              )
            );

            const remainingAmount = Math.max(
              0,
              Number(goal.target_amount) - Number(goal.saved_amount)
            );

            const monthsLeft = goal.deadline
              ? Math.max(
                  1,
                  (new Date(goal.deadline + 'T00:00:00').getFullYear() - new Date().getFullYear()) * 12 +
                  (new Date(goal.deadline + 'T00:00:00').getMonth() - new Date().getMonth()) +
                  (new Date(goal.deadline + 'T00:00:00').getDate() > new Date().getDate() ? 1 : 0)
                )
              : null;

            const monthlySaving = monthsLeft
              ? Math.ceil(remainingAmount / monthsLeft)
              : null;

            const daysLeft = goal.deadline
              ? Math.ceil(
                  (new Date(goal.deadline + 'T00:00:00') -
                    new Date(new Date().toDateString())) /
                    (1000 * 60 * 60 * 24)
                )
              : null;

            const goalStatus =
              percent >= 100
                ? 'completed'
                : daysLeft !== null && daysLeft < 0
                ? 'overdue'
                : daysLeft !== null && daysLeft <= 30
                ? 'urgent'
                : 'normal';

            return (
              <div key={goal.id} className="rounded-2xl bg-slate-500/5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold">{goal.title}</p>

                  <button
                    type="button"
                    onClick={() => setEditingSavingsGoal({ ...goal })}
                    className="rounded-lg border border-indigo-200 px-2 py-1 text-xs text-indigo-600 hover:bg-indigo-50"
                  >
                    ✏️ Sửa
                  </button>

                  <div className="flex items-center gap-2">
                    {goalStatus === 'completed' && (
                      <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-xs font-semibold text-emerald-600">
                        ✓ Hoàn thành
                      </span>
                    )}

                    {goalStatus === 'urgent' && (
                      <span className="rounded-full bg-amber-500/10 px-2 py-1 text-xs font-semibold text-amber-600">
                        ⚠ Sắp đến hạn
                      </span>
                    )}

                    {goalStatus === 'overdue' && (
                      <span className="rounded-full bg-rose-500/10 px-2 py-1 text-xs font-semibold text-rose-600">
                        Quá hạn
                      </span>
                    )}

                    <span className="text-sm font-bold text-indigo-500">
                      {percent}%
                    </span>
                  </div>
                </div>

                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                    style={{ width: `${percent}%` }}
                  />
                </div>

                <div className="mt-2 flex justify-between text-xs text-slate-500">
                  <span>
                    {profile.currency}{Number(goal.saved_amount).toLocaleString()}
                  </span>
                  <span>
                    / {profile.currency}{Number(goal.target_amount).toLocaleString()}
                  </span>
                </div>

                {editingSavingsGoal?.id === goal.id && (
                  <form
                    onSubmit={saveSavingsGoalEdit}
                    className="mt-3 space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3"
                  >
                    <p className="text-sm font-bold text-indigo-900">
                      ✏️ Chỉnh sửa mục tiêu
                    </p>

                    <input
                      type="text"
                      value={editingSavingsGoal.title}
                      onChange={(e) =>
                        setEditingSavingsGoal((prev) => ({
                          ...prev,
                          title: e.target.value,
                        }))
                      }
                      placeholder="Tên mục tiêu"
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                    />

                    <input
                      type="number"
                      min="1"
                      value={editingSavingsGoal.target_amount}
                      onChange={(e) =>
                        setEditingSavingsGoal((prev) => ({
                          ...prev,
                          target_amount: e.target.value,
                        }))
                      }
                      placeholder="Số tiền mục tiêu"
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                    />

                    <input
                      type="number"
                      min="0"
                      value={editingSavingsGoal.saved_amount}
                      onChange={(e) =>
                        setEditingSavingsGoal((prev) => ({
                          ...prev,
                          saved_amount: e.target.value,
                        }))
                      }
                      placeholder="Số tiền đã tiết kiệm"
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                    />

                    <label className="block text-xs font-medium text-slate-600">
                      Hạn hoàn thành
                    </label>

                    <input
                      type="date"
                      value={editingSavingsGoal.deadline || ''}
                      onChange={(e) =>
                        setEditingSavingsGoal((prev) => ({
                          ...prev,
                          deadline: e.target.value,
                        }))
                      }
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                    />

                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
                      >
                        Lưu chỉnh sửa
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditingSavingsGoal(null)}
                        className="rounded-xl border px-4 py-2 text-xs"
                      >
                        Hủy
                      </button>
                    </div>
                  </form>
                )}

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-rose-500/10 p-3">
                    <p className="text-xs text-rose-500">💰 Còn thiếu</p>
                    <p className="mt-1 text-sm font-bold text-rose-500">
                      {profile.currency}{remainingAmount.toLocaleString()}
                    </p>
                  </div>

                  <div className="rounded-xl bg-indigo-500/10 p-3">
                    <p className="text-xs text-indigo-500">🎯 Cần tiết kiệm/tháng</p>
                    <p className="mt-1 text-sm font-bold text-indigo-500">
                      {monthlySaving === null
                        ? 'Chưa đặt hạn'
                        : `${profile.currency}${monthlySaving.toLocaleString()}`}
                    </p>
                  </div>
                </div>

                {monthsLeft !== null && (
                  <p className="mt-2 text-xs text-slate-500">
                    📅 Còn khoảng {monthsLeft} tháng để hoàn thành mục tiêu.
                  </p>
                )}

                {goal.deadline && (
                  <p className="mt-2 text-xs text-slate-500">
                    📅 Hạn hoàn thành: {goal.deadline}
                  </p>
                )}

                <div className="mt-4 space-y-3 rounded-xl border border-slate-200 p-3">
                  <p className="text-sm font-bold">💰 Giao dịch tiết kiệm</p>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setTransactionForm((prev) => ({ ...prev, type: 'deposit' }))
                      }
                      className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold ${
                        transactionForm.type === 'deposit'
                          ? 'bg-emerald-600 text-white'
                          : 'border text-slate-600'
                      }`}
                    >
                      ➕ Nạp tiền
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setTransactionForm((prev) => ({ ...prev, type: 'withdraw' }))
                      }
                      className={`flex-1 rounded-xl px-3 py-2 text-xs font-semibold ${
                        transactionForm.type === 'withdraw'
                          ? 'bg-rose-600 text-white'
                          : 'border text-slate-600'
                      }`}
                    >
                      ➖ Rút tiền
                    </button>
                  </div>

                  <input
                    type="number"
                    min="1"
                    value={transactionForm.amount}
                    onChange={(e) =>
                      setTransactionForm((prev) => ({
                        ...prev,
                        amount: e.target.value,
                      }))
                    }
                    placeholder="Nhập số tiền"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />

                  <input
                    type="date"
                    value={transactionForm.transaction_date}
                    onChange={(e) =>
                      setTransactionForm((prev) => ({
                        ...prev,
                        transaction_date: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />

                  <input
                    type="text"
                    value={transactionForm.note}
                    onChange={(e) =>
                      setTransactionForm((prev) => ({
                        ...prev,
                        note: e.target.value,
                      }))
                    }
                    placeholder="Ghi chú (không bắt buộc)"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />

                  <button
                    type="button"
                    onClick={() => addSavingsTransaction(goal)}
                    className={`w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-white ${
                      transactionForm.type === 'deposit'
                        ? 'bg-emerald-600'
                        : 'bg-rose-600'
                    }`}
                  >
                    {transactionForm.type === 'deposit'
                      ? 'Xác nhận nạp tiền'
                      : 'Xác nhận rút tiền'}
                  </button>
                </div>

                <div className="mt-4 border-t border-slate-200 pt-3">
                  <p className="mb-2 text-sm font-bold">
                    📜 Lịch sử giao dịch
                  </p>

                  {savingsTransactions.filter(
                    (item) => item.goal_id === goal.id
                  ).length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Chưa có giao dịch nào.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {savingsTransactions
                        .filter((item) => item.goal_id === goal.id)
                        .map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 rounded-xl bg-slate-500/5 p-3"
                          >
                            <div>
                              <p className={`text-xs font-bold ${
                                item.type === 'deposit'
                                  ? 'text-emerald-600'
                                  : 'text-rose-600'
                              }`}>
                                {item.type === 'deposit' ? '➕ Nạp tiền' : '➖ Rút tiền'}
                              </p>

                              <p className="mt-1 text-xs text-slate-500">
                                {item.transaction_date}
                              </p>

                              {item.note && (
                                <p className="mt-1 text-xs text-slate-400">
                                  {item.note}
                                </p>
                              )}
                            </div>

                            <p className={`text-sm font-bold ${
                              item.type === 'deposit'
                                ? 'text-emerald-600'
                                : 'text-rose-600'
                            }`}>
                              {item.type === 'deposit' ? '+' : '-'}
                              {profile.currency}{Number(item.amount).toLocaleString()}
                            </p>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex gap-2">
                  <input
                    type="number"
                    min="0"
                    max={goal.target_amount}
                    defaultValue={goal.saved_amount}
                    id={`saving-${goal.id}`}
                    placeholder="Số tiền đã tiết kiệm"
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />

                  <button
                    type="button"
                    onClick={() => {
                      const input = document.getElementById(`saving-${goal.id}`);
                      updateSavingsGoal(goal, input.value);
                    }}
                    className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"
                  >
                    Cập nhật
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Bạn có chắc muốn xóa mục tiêu "${goal.title}" không?`)) {
                        deleteSavingsGoal(goal);
                      }
                    }}
                    className="rounded-xl bg-rose-500 px-3 py-2 text-xs font-semibold text-white"
                  >
                    🗑️ Xóa
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>

    <div className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
      <div>
        <h2 className="text-sm font-bold">📈 Tăng trưởng tiết kiệm</h2>
        <p className="mt-1 text-xs text-slate-500">
          Nạp và rút tiền trong 6 tháng gần nhất
        </p>
      </div>

      {savingsMonthlyTrend.map((item) => {
        const maxValue = Math.max(
          1,
          ...savingsMonthlyTrend.map((month) =>
            Math.max(month.deposits, month.withdrawals)
          )
        );

        return (
          <div key={item.month} className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="font-semibold">{item.month}</span>
              <span className="text-slate-500">
                Cân đối: {item.net.toLocaleString('ja-JP')} ¥
              </span>
            </div>

            <div className="space-y-1">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{
                    width: `${(item.deposits / maxValue) * 100}%`,
                  }}
                />
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-rose-500"
                  style={{
                    width: `${(item.withdrawals / maxValue) * 100}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex justify-between text-xs">
              <span className="text-emerald-600">
                +¥{item.deposits.toLocaleString('ja-JP')}
              </span>
              <span className="text-rose-500">
                -¥{item.withdrawals.toLocaleString('ja-JP')}
              </span>
            </div>
          </div>
        );
      })}

      <div className="flex gap-4 text-xs text-slate-500">
        <span>🟢 Tiền nạp</span>
        <span>🔴 Tiền rút</span>
      </div>
    </div>

    <div className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
      <div>
        <h2 className="text-sm font-bold">🎯 Ngân sách hàng tháng</h2>
        <p className="mt-1 text-xs text-slate-500">
          Đặt giới hạn chi tiêu cho từng danh mục
        </p>

        <div className="mt-3">
          <label className="mb-1 block text-xs font-semibold text-slate-500">
            📅 Xem ngân sách tháng
          </label>

          <input
            type="month"
            value={selectedBudgetMonth}
            onChange={(e) => {
              setSelectedBudgetMonth(e.target.value);
              setBudgetForm((prev) => ({
                ...prev,
                budget_month: `${e.target.value}-01`,
              }));
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
          />

          <form onSubmit={addBudget} className="space-y-3">
            <select
              value={budgetForm.category}
              onChange={(e) =>
                setBudgetForm((prev) => ({
                  ...prev,
                  category: e.target.value,
                }))
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
            >
              <option value="Ăn uống">Ăn uống</option>
              <option value="Đi lại">Đi lại</option>
              <option value="Mua sắm">Mua sắm</option>
              <option value="Nhà ở">Nhà ở</option>
              <option value="Giải trí">Giải trí</option>
              <option value="Khác">Khác</option>
            </select>

            <input
              type="number"
              min="1"
              value={budgetForm.monthly_limit}
              onChange={(e) =>
                setBudgetForm((prev) => ({
                  ...prev,
                  monthly_limit: e.target.value,
                }))
              }
              placeholder="Ngân sách (¥)"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
            />

            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white"
            >
              + Lưu ngân sách
            </button>
          </form>
        </div>
      </div>

      {budgetStats.length > 0 && (
        <div className="space-y-3 border-t border-slate-500/10 pt-4">
          <h3 className="text-sm font-bold">📊 Theo dõi ngân sách tháng này</h3>

          {budgetStats.map((budget) => (
            <div
              key={budget.id}
              className="space-y-2 rounded-xl border border-slate-500/10 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{budget.category}</span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingBudget({ ...budget })}
                    className="rounded-lg border border-indigo-200 px-2 py-1 text-xs text-indigo-600"
                  >
                    ✏️ Sửa
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteBudget(budget)}
                    className="rounded-lg border border-rose-200 px-2 py-1 text-xs text-rose-600"
                  >
                    🗑️ Xóa
                  </button>
                </div>

                <span className={`text-xs font-bold ${
                  budget.warning === 'danger'
                    ? 'text-rose-500'
                    : budget.warning === 'warning'
                    ? 'text-amber-500'
                    : 'text-emerald-600'
                }`}>
                  {budget.percent}%
                </span>
              </div>

              {editingBudget?.id === budget.id && (
                <form
                  onSubmit={saveBudgetEdit}
                  className="space-y-2 rounded-xl bg-indigo-50 p-3"
                >
                  <p className="text-sm font-bold text-indigo-700">
                    ✏️ Chỉnh sửa ngân sách
                  </p>

                  <select
                    value={editingBudget.category}
                    onChange={(e) =>
                      setEditingBudget((prev) => ({
                        ...prev,
                        category: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="Ăn uống">Ăn uống</option>
                    <option value="Đi lại">Đi lại</option>
                    <option value="Mua sắm">Mua sắm</option>
                    <option value="Nhà ở">Nhà ở</option>
                    <option value="Giải trí">Giải trí</option>
                    <option value="Khác">Khác</option>
                  </select>

                  <input
                    type="number"
                    min="1"
                    value={editingBudget.monthly_limit}
                    onChange={(e) =>
                      setEditingBudget((prev) => ({
                        ...prev,
                        monthly_limit: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"
                    >
                      Lưu thay đổi
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditingBudget(null)}
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    >
                      Hủy
                    </button>
                  </div>
                </form>
              )}

              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full ${
                    budget.warning === 'danger'
                      ? 'bg-rose-500'
                      : budget.warning === 'warning'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, budget.percent)}%` }}
                />
              </div>

              <div className="flex justify-between text-xs text-slate-500">
                <span>Đã chi: ¥{budget.spent.toLocaleString('ja-JP')}</span>
                <span>Ngân sách: ¥{Number(budget.monthly_limit).toLocaleString('ja-JP')}</span>
              </div>

              {budget.warning === 'danger' ? (
                <p className="text-xs font-semibold text-rose-500">
                  ⚠️ Đã vượt ngân sách!
                </p>
              ) : budget.warning === 'warning' ? (
                <p className="text-xs font-semibold text-amber-500">
                  ⚠️ Bạn đã sử dụng ít nhất 80% ngân sách.
                </p>
              ) : (
                <p className="text-xs text-emerald-600">
                  Còn lại: ¥{budget.remaining.toLocaleString('ja-JP')}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>

    <div className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
      <div>
        <h2 className="text-sm font-bold">📊 Ngân sách vs Chi tiêu</h2>
        <p className="mt-1 text-xs text-slate-500">
          Tổng quan ngân sách tháng hiện tại
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-indigo-500/10 p-3">
          <p className="text-xs text-slate-500">Tổng ngân sách</p>
          <p className="mt-1 text-lg font-bold text-indigo-500">
            ¥{budgetOverview.totalBudget.toLocaleString('ja-JP')}
          </p>
        </div>

        <div className="rounded-2xl bg-rose-500/10 p-3">
          <p className="text-xs text-slate-500">Đã chi tiêu</p>
          <p className="mt-1 text-lg font-bold text-rose-500">
            ¥{budgetOverview.totalSpent.toLocaleString('ja-JP')}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-xs">
          <span className="font-semibold">Mức sử dụng ngân sách</span>
          <span className="font-bold">{budgetOverview.percent}%</span>
        </div>

        <div className="h-3 overflow-hidden rounded-full bg-slate-200">
          <div
            className={`h-full rounded-full ${
              budgetOverview.percent >= 100
                ? 'bg-rose-500'
                : budgetOverview.percent >= 80
                ? 'bg-amber-500'
                : 'bg-emerald-500'
            }`}
            style={{
              width: `${Math.min(100, budgetOverview.percent)}%`,
            }}
          />
        </div>

        <div className="flex justify-between text-xs text-slate-500">
          <span>
            {budgetOverview.remaining >= 0 ? 'Còn lại' : 'Vượt ngân sách'}
          </span>
          <span className="font-semibold">
            ¥{Math.abs(budgetOverview.remaining).toLocaleString('ja-JP')}
          </span>
        </div>
      </div>

      <div className="space-y-3">
        {budgetStats.map((budget) => (
          <div key={budget.id}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-medium">{budget.category}</span>
              <span className="text-slate-500">
                ¥{budget.spent.toLocaleString('ja-JP')} / ¥{Number(budget.monthly_limit).toLocaleString('ja-JP')}
              </span>
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full ${
                  budget.warning === 'danger'
                    ? 'bg-rose-500'
                    : budget.warning === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-indigo-500'
                }`}
                style={{ width: `${Math.min(100, budget.percent)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>

    <div className={`rounded-3xl border p-5 divide-y divide-slate-500/10 ${cardSurface}`}>
      <h2 className="mb-3 text-sm font-bold">💰 Lịch sử thu nhập</h2>

      {!Array.isArray(incomes) || incomes.length === 0 ? (
        <p className="text-xs text-slate-500 py-2">Chưa có khoản thu nhập nào.</p>
      ) : (
        (Array.isArray(incomes) ? incomes : []).map((income) => (
  <div key={income.id} className="flex items-center justify-between gap-3 py-3 text-xs">
    <div className="min-w-0">
      <div className="text-sm font-semibold">{income.title}</div>
      <div className="text-slate-500">
        {income.category} · {income.received_at}
      </div>
    </div>

    <div className="flex shrink-0 items-center gap-3">
      <span className="text-sm font-bold text-emerald-500">
        +{profile.currency}{Number(income.amount).toLocaleString()}
      </span>

      <button
        type="button"
        onClick={() => {
          setEditingIncome(income);
                    setIncomeForm({
            title: income.title || '',
            amount: String(income.amount || ''),
            category: income.category || 'Lương',
            date: income.received_at || todayStr,
          });

          document.getElementById('income-form')?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
        }}
        className="rounded-lg border border-indigo-500/30 px-2 py-1 font-semibold text-indigo-500"
      >
        ✏️ Sửa
      </button>
    </div>
  </div>
))
      )}
    </div>

    <div className={`rounded-3xl border p-5 divide-y divide-slate-500/10 ${cardSurface}`}>
      {expenses.length === 0 ? (
        <p className="text-xs text-slate-500">Chưa có khoản chi nào.</p>
      ) : (
        expenses.map((e) => (
  <div key={e.id} className="flex items-center justify-between gap-3 py-3 text-xs">
    <div className="min-w-0">
      <div className="text-sm font-semibold">{e.title}</div>
      <div className="text-slate-500">
        {e.category} · {e.spent_at || e.date}
      </div>
    </div>

    <div className="flex shrink-0 items-center gap-3">
      <span className="text-sm font-bold text-rose-500">
        -{profile.currency}{Number(e.amount).toLocaleString()}
      </span>

      <button
        type="button"
        onClick={() => {
          setEditingExpense(e);
          setExpenseForm({
            title: e.title || '',
            amount: String(e.amount || ''),
            category: e.category || 'Ăn uống',
            date: e.spent_at || e.date || todayStr,
          });
          document.getElementById('expense-form')?.scrollIntoView({
          behavior: 'smooth',
           block: 'center',
         });
        }}
        className="rounded-lg border border-indigo-500/30 px-2 py-1 font-semibold text-indigo-500"
      >
        ✏️ Sửa
      </button>
    </div>
  </div>
))
      )}
    </div>
  </div>
)}
        {tab === 'schedule' && (
          <div className="mx-auto max-w-5xl space-y-4">
            <section className={`rounded-3xl border p-5 space-y-4 ${cardSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold tracking-tight">
                    Lịch trình · {calendarYear}/{String(calendarMonthNum).padStart(2, '0')}
                  </h2>
                  <p className="text-xs text-slate-500">Ngày đang chọn: {selectedDate}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCalendarMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
                    className="rounded-xl border border-slate-500/20 px-3 py-1.5 text-xs font-bold"
                  >
                    ‹
                  </button>
                  <button
                    onClick={() => setCalendarMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
                    className="rounded-xl border border-slate-500/20 px-3 py-1.5 text-xs font-bold"
                  >
                    ›
                  </button>
                  <button
                    onClick={openNewEventModal}
                    className="rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20"
                  >
                    + Sự kiện
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
                {['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map((d) => (
                  <div key={d} className="py-1">{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: firstWeekday }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="h-12" />
                ))}
                {Array.from({ length: calendarDays }).map((_, idx) => {
                  const day = idx + 1;
                  const ymd = `${calendarYear}-${String(calendarMonthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                  const isSelected = ymd === selectedDate;
                  const isToday = ymd === todayStr;
                  const hasEvent = eventDatesSet.has(ymd);
                  return (
                    <button
                      key={ymd}
                      onClick={() => setSelectedDate(ymd)}
                      className={`relative flex h-12 flex-col items-center justify-center rounded-2xl border text-xs transition ${
                        isSelected
                          ? 'border-indigo-500 bg-gradient-to-br from-indigo-600 to-fuchsia-600 font-bold text-white shadow-lg shadow-indigo-500/25'
                          : isToday
                          ? 'border-indigo-400/60 bg-indigo-500/10 font-bold text-indigo-500'
                          : dark
                          ? 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                          : 'border-slate-200/70 bg-white/70 hover:border-indigo-300'
                      }`}
                    >
                      <span>{day}</span>
                      {hasEvent && (
                        <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${isSelected ? 'bg-white' : 'bg-fuchsia-500'}`} />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-slate-500/15 pt-4 space-y-2.5">
                <h3 className="text-sm font-bold">Sự kiện ngày {selectedDate}</h3>
                {selectedEvents.length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có sự kiện nào trong ngày này.</p>
                ) : (
                  selectedEvents.map((ev) => (
                    <button
                      key={ev.id}
                      onClick={() => openEditEventModal(ev)}
                      className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left text-xs transition hover:border-indigo-400 ${
                        dark ? 'border-slate-800 bg-slate-950/70' : 'border-slate-200 bg-slate-50/90'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-semibold">{ev.title}</div>
                        {ev.notes && <div className="mt-0.5 text-slate-500">{ev.notes}</div>}
                      </div>
                      <span className="rounded-full bg-indigo-500/10 px-2.5 py-1 font-semibold text-indigo-500">
                        {ev.start_time || 'Cả ngày'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Milestone modal */}
      {milestoneModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form onSubmit={saveMilestone} className="w-full max-w-sm rounded-3xl bg-white p-6 text-slate-900 shadow-2xl space-y-3.5">
            <h3 className="text-base font-bold">Mốc đếm ngày</h3>
            <div className="flex gap-2">
              <input
                value={milestoneModal.emoji}
                onChange={(e) => setMilestoneModal((m) => ({ ...m, emoji: e.target.value }))}
                className="w-16 rounded-xl border border-slate-300 px-2 py-2.5 text-center text-sm"
              />
              <input
                value={milestoneModal.title}
                onChange={(e) => setMilestoneModal((m) => ({ ...m, title: e.target.value }))}
                placeholder="VD: Ở Nhật, Ngày yêu"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
            <input
              type="date"
              value={milestoneModal.startDate}
              onChange={(e) => setMilestoneModal((m) => ({ ...m, startDate: e.target.value }))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
            <div className="flex justify-between gap-2 pt-2">
              {milestoneModal.id ? (
                <button type="button" onClick={() => deleteMilestone(milestoneModal.id)} className="text-xs font-semibold text-rose-600">
                  Xóa
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button type="button" onClick={() => setMilestoneModal(null)} className="rounded-xl border px-3.5 py-2 text-xs font-medium">
                  Hủy
                </button>
               
                <button type="submit" className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white">
                  Lưu
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Event modal */}
      {eventModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form onSubmit={saveEvent} className="w-full max-w-sm rounded-3xl bg-white p-6 text-slate-900 shadow-2xl space-y-3.5">
            <h3 className="text-base font-bold">{editingEvent ? 'Sửa sự kiện' : 'Thêm sự kiện'}</h3>
            <input
              value={eventForm.title}
              onChange={(e) => setEventForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Tên sự kiện"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={eventForm.event_date}
                onChange={(e) => setEventForm((f) => ({ ...f, event_date: e.target.value }))}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="time"
                value={eventForm.start_time}
                onChange={(e) => setEventForm((f) => ({ ...f, start_time: e.target.value }))}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <input
              value={eventForm.notes}
              onChange={(e) => setEventForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Ghi chú"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <div className="flex justify-between gap-2 pt-2">
              {editingEvent ? (
                <button type="button" onClick={() => deleteEvent(editingEvent.id)} className="text-xs font-semibold text-rose-600">
                  Xóa
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
  <button
    type="button"
    onClick={() => {
      setEventModal(false);
      setEditingEvent(null);
    }}
    className="rounded-xl border px-3.5 py-2 text-xs font-medium"
  >
    Hủy
  </button>

  <button
    type="submit"
    className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white"
  >
    Lưu
  </button>
</div>
</div>
</form>
</div>
)}
               
{/* PWA Update Notification */}
{updateAvailable && (
  <div className="fixed bottom-24 left-3 right-3 z-40 mx-auto max-w-md">
    <div className={`flex items-center justify-between gap-3 rounded-2xl border p-4 shadow-2xl backdrop-blur-2xl ${
      dark
        ? 'border-violet-400/20 bg-[#171426]/95 text-white'
        : 'border-violet-200 bg-white/95 text-slate-900'
    }`}>
      <div className="min-w-0">
        <p className="text-sm font-bold">
          ✨ KIÊN CT phiên bản mới
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Có bản cập nhật mới. Hãy cập nhật ngay!
        </p>
      </div>

      <button
        type="button"
        onClick={applyPwaUpdate}
        className="shrink-0 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg"
      >
        Cập nhật
      </button>
    </div>
  </div>
)}
 {/* Floating Glass Dock */}
      <div className="bottom-dock pointer-events-none fixed inset-x-0 bottom-3 z-30 flex justify-center px-3">
        <nav
          className={`pointer-events-auto grid w-full max-w-md grid-cols-5 gap-1 rounded-3xl border p-1.5 shadow-2xl backdrop-blur-2xl ${
            dark
            ? 'border-white/[0.09] bg-[#111522]/95 shadow-black/60'
            : 'border-white/80 bg-white/85 shadow-slate-300/60'
          }`}
        >
          {NAV_ITEMS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center rounded-2xl py-2 text-[10px] font-semibold transition-all duration-300 hover:-translate-y-0.5 active:scale-95 ${
                  active
                ? dark
                ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 text-white shadow-lg shadow-violet-500/30 ring-1 ring-white/15'
                : 'bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white shadow-md shadow-indigo-500/25'
                : dark
                ? 'text-slate-500 hover:bg-white/[0.05] hover:text-violet-200'
                 : 'text-slate-500 hover:bg-violet-50 hover:text-slate-900'
                }`}
              >
                <span className="text-sm leading-none">{item.icon}</span>
                <span className="mt-1">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}