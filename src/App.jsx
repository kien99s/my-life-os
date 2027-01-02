import { useEffect, useMemo, useState } from 'react';
import { supabase } from './lib/supabase';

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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');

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
    priority: 'Cao',
    note: '',
  });

  const [expenses, setExpenses] = useState(() => readLocal(STORAGE_KEYS.expenses, []));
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
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    amount: '',
    category: 'Ăn uống',
    date: toYMD(),
  });

  const pushNotice = (msg) => {
    setNotice(msg);
    window.clearTimeout(pushNotice._t);
    pushNotice._t = window.setTimeout(() => setNotice(''), 2600);
  };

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
      const [tRes, eRes, mRes, pRes, evRes] = await Promise.all([
        supabase.from('tasks').select('*').eq('created_by', userId).order('created_at', { ascending: false }),
        supabase.from('expenses').select('*').eq('user_id', userId).order('spent_at', { ascending: false }),
        supabase.from('milestones').select('*').eq('created_by', userId),
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
        supabase.from('events').select('*').eq('created_by', userId).order('event_date', { ascending: true }),
      ]);

      if (!tRes.error && tRes.data?.length) setTasks(tRes.data);
      if (eRes.error) {
  pushNotice(`Lỗi tải chi tiêu: ${eRes.error.message}`);
} else {
  setExpenses(eRes.data || []);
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

  const weeks = useMemo(() => getMonthWeeks(yearNum, monthNum - 1), [yearNum, monthNum]);
  const ageInfo = useMemo(() => calcAgeAndBirthday(profile.birthDate), [profile.birthDate]);

  const monthExpenses = useMemo(
    () => expenses.filter((e) => (e.spent_at || e.date || '').startsWith(monthKey)),
    [expenses, monthKey]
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

  const groupedTasks = useMemo(() => {
    const active = tasks.filter((t) => !isTaskDone(t));
    const attention = active.filter(
      (t) => (t.due_date && t.due_date <= todayStr) || t.priority === 'Cao'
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

  const addTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim()) return;

    const userId = session?.user?.id;
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    const dbPayload = {
      id,
      ...(workspaceId ? { workspace_id: workspaceId } : {}),
      created_by: userId,
      title: taskForm.title.trim(),
      start_date: taskForm.startDate || todayStr,
      due_date: taskForm.dueDate || taskForm.startDate || todayStr,
      priority: taskForm.priority,
      notes: taskForm.note.trim(),
      status: 'open',
      created_at: createdAt,
    };

    const localPayload = {
      ...dbPayload,
      done: false,
    };

    setTasks((prev) => [localPayload, ...prev]);
    setTaskForm({ title: '', startDate: todayStr, dueDate: todayStr, priority: 'Cao', note: '' });
    pushNotice('Đã thêm công việc');

    if (userId) {
      const { error } = await supabase.from('tasks').insert(dbPayload);
      if (error) {
        setTasks((prev) => prev.filter((t) => t.id !== id));
        pushNotice(`Lỗi lưu Supabase: ${error.message}`);
      }
    }
  };
 const toggleTask = async (task) => {
  const nextDone = !isTaskDone(task);
  const nextStatus = nextDone ? 'done' : 'open';

  setTasks((prev) =>
    prev.map((t) => (t.id === task.id ? { ...t, done: nextDone, status: nextStatus } : t))
  );

  if (session?.user?.id) {
    const { error } = await supabase
      .from('tasks')
      .update({ status: nextStatus })
      .eq('id', task.id)
      .eq('created_by', session.user.id);

    if (error) {
      pushNotice(`Lỗi cập nhật: ${error.message}`);
    }
  }
};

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
    ? 'bg-slate-900/75 border-slate-800/80 shadow-xl shadow-black/25 backdrop-blur-xl'
    : 'bg-white/85 border-white/80 shadow-lg shadow-slate-200/60 ring-1 ring-slate-200/60 backdrop-blur-xl';

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200">
        <div className="flex items-center gap-3 text-sm font-medium">
          <span className="h-2.5 w-2.5 animate-ping rounded-full bg-indigo-400" />
          Đang khởi tạo không gian làm việc...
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
              <h1 className="text-xl font-bold tracking-tight">My Life OS</h1>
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

  return (
    <div
      className={`relative min-h-screen w-full overflow-x-hidden pb-28 transition-colors duration-300 ${
        dark ? 'bg-[#070b14] text-slate-100' : 'bg-[#f4f6fb] text-slate-900'
      }`}
    >
      {/* Ambient gradient blobs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -top-28 -left-24 h-80 w-80 rounded-full blur-3xl ${
            dark ? 'bg-indigo-600/20' : 'bg-indigo-300/35'
          }`}
        />
        <div
          className={`absolute top-12 -right-24 h-80 w-80 rounded-full blur-3xl ${
            dark ? 'bg-fuchsia-600/15' : 'bg-pink-300/30'
          }`}
        />
        <div
          className={`absolute bottom-16 left-1/3 h-72 w-72 rounded-full blur-3xl ${
            dark ? 'bg-cyan-600/10' : 'bg-sky-200/40'
          }`}
        />
      </div>

      {/* Header */}
      <header
        className={`sticky top-0 z-20 border-b backdrop-blur-2xl ${
          dark ? 'border-slate-800/70 bg-[#070b14]/75' : 'border-white/70 bg-white/70'
        }`}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-sm font-bold text-white shadow-lg shadow-indigo-500/25">
              {(profile.name || 'K').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="text-base font-bold tracking-tight">My Life OS</div>
              <div className={`text-[11px] ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                Personal Workspace · {profile.name}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setDark((d) => !d)}
              className={`rounded-xl border px-3 py-2 text-xs font-medium transition hover:scale-105 ${
                dark
                  ? 'border-slate-700/80 bg-slate-900/80 text-amber-300'
                  : 'border-slate-200/80 bg-white/80 text-slate-700'
              }`}
              title="Đổi giao diện Sáng / Tối"
            >
              {dark ? '☀️' : '🌙'}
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
            <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-6 text-white shadow-2xl shadow-indigo-500/25">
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
                  <div className="rounded-2xl border border-white/15 bg-white/12 p-3.5 backdrop-blur-md">
                    <div className="text-[11px] text-white/75">Tuổi hiện tại</div>
                    <div className="mt-1 text-xl font-bold">{ageInfo.years} tuổi</div>
                    <div className="text-[10px] text-white/75">
                      {ageInfo.months} tháng {ageInfo.days} ngày
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/15 bg-white/12 p-3.5 backdrop-blur-md">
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
                  label: 'Đang mở',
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
                  className={`rounded-3xl border bg-gradient-to-br p-4 transition duration-200 hover:-translate-y-0.5 ${cardSurface} ${stat.accent}`}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/70 text-lg shadow-sm dark:bg-slate-800/80">
                    {stat.icon}
                  </div>
                  <p className={`mt-3 text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>{stat.label}</p>
                  <p className="mt-0.5 text-xl font-bold tracking-tight">{stat.value}</p>
                </div>
              ))}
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
                        <div className="min-w-0">
                          <p className="font-semibold">{t.title}</p>
                          <p className="text-[11px] text-slate-500">Hạn: {t.due_date || 'Chưa đặt'}</p>
                        </div>
                      </label>
                      <span className="shrink-0 rounded-full bg-indigo-500/10 px-2.5 py-1 text-[10px] font-semibold text-indigo-500">
                        {t.priority || 'Bình thường'}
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
            <section className={`rounded-3xl border p-5 space-y-5 ${cardSurface}`}>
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
            <form onSubmit={addTask} className={`rounded-3xl border p-5 space-y-3 ${cardSurface}`}>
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
                  <option>Cao</option>
                  <option>Trung bình</option>
                  <option>Thấp</option>
                </select>
              </div>
              <input
                value={taskForm.note}
                onChange={(e) => setTaskForm((f) => ({ ...f, note: e.target.value }))}
                placeholder="Ghi chú ngắn (tùy chọn)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20"
              >
                Lưu công việc
              </button>
            </form>

            <div className={`rounded-3xl border p-5 divide-y divide-slate-500/10 ${cardSurface}`}>
              {tasks.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có công việc nào.</p>
              ) : (
                tasks.map((t) => (
                  <label key={t.id} className="flex cursor-pointer items-center justify-between py-3 text-sm">
                    <span className={`flex items-center gap-3 ${isTaskDone(t) ? 'line-through text-slate-400' : 'font-medium'}`}>
                      <input type="checkbox" checked={isTaskDone(t)} onChange={() => toggleTask(t)} className="h-4 w-4 accent-indigo-600" />
                      {t.title}
                    </span>
                    <span className="text-xs text-slate-500">{t.due_date}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'finance' && (
          <div className="mx-auto max-w-5xl space-y-4">
            <form onSubmit={addExpense} className={`rounded-3xl border p-5 space-y-3 ${cardSurface}`}>
              <h2 className="text-sm font-bold">Ghi chi tiêu</h2>
              <input
                value={expenseForm.title}
                onChange={(e) => setExpenseForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Khoản chi"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
              />
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="number"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm((f) => ({ ...f, amount: e.target.value }))}
                  placeholder="Số tiền"
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
                />
                <input
                  value={expenseForm.category}
                  onChange={(e) => setExpenseForm((f) => ({ ...f, category: e.target.value }))}
                  placeholder="Danh mục"
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900"
                />
                <input
                  type="date"
                  value={expenseForm.date}
                  onChange={(e) => setExpenseForm((f) => ({ ...f, date: e.target.value }))}
                  className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-slate-900 to-indigo-900 py-2.5 text-sm font-semibold text-white shadow-lg"
              >
                Thêm chi tiêu
              </button>
            </form>

            <div className={`rounded-3xl border p-5 divide-y divide-slate-500/10 ${cardSurface}`}>
              {expenses.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có khoản chi nào.</p>
              ) : (
                expenses.map((e) => (
                  <div key={e.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <div className="text-sm font-semibold">{e.title}</div>
                      <div className="text-slate-500">{e.category} · {e.spent_at || e.date}</div>
                    </div>
                    <span className="text-sm font-bold text-rose-500">
                      -{profile.currency}{Number(e.amount).toLocaleString()}
                    </span>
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
                <button type="submit" className="rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white">
                  Lưu
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

 {/* Floating Glass Dock */}
      <div className="bottom-dock pointer-events-none fixed inset-x-0 bottom-3 z-30 flex justify-center px-3">
        <nav
          className={`pointer-events-auto grid w-full max-w-md grid-cols-5 gap-1 rounded-3xl border p-1.5 shadow-2xl backdrop-blur-2xl ${
            dark
              ? 'border-slate-700/70 bg-slate-900/80 shadow-black/50'
              : 'border-white/80 bg-white/80 shadow-slate-300/60'
          }`}
        >
          {NAV_ITEMS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center rounded-2xl py-2 text-[10px] font-semibold transition ${
                  active
                    ? 'bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white shadow-md shadow-indigo-500/25'
                    : dark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-500 hover:text-slate-900'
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
