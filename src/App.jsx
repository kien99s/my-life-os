
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import './App.css'

const menus = [
  { id: 'home', icon: '⌂', vi: 'Tổng quan', jp: 'ホーム' },
  { id: 'tasks', icon: '✓', vi: 'Công việc', jp: 'タスク' },
  { id: 'finance', icon: '¥', vi: 'Tài chính', jp: '家計管理' },
  { id: 'calendar', icon: '▦', vi: 'Lịch trình', jp: '予定' },
  { id: 'goals', icon: '◎', vi: 'Mục tiêu', jp: '目標' },
  { id: 'notes', icon: '▤', vi: 'Ghi chú', jp: 'ノート' },
]

function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [workspaceLoading, setWorkspaceLoading] = useState(false)
  const [workspaceId, setWorkspaceId] = useState(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState('home')
  const [language, setLanguage] = useState('vi')

  const [tasks, setTasks] = useState([])
  const [newTask, setNewTask] = useState('')
  const [newPriority, setNewPriority] = useState('medium')
  const [newDueDate, setNewDueDate] = useState('')
  const [taskFilter, setTaskFilter] = useState('all')
  const [saving, setSaving] = useState(false)

  const [editingTask, setEditingTask] = useState(null)
  const [editTaskName, setEditTaskName] = useState('')
  const [editPriority, setEditPriority] = useState('medium')
  const [editDueDate, setEditDueDate] = useState('')

  const vi = language === 'vi'
  const remainingTasks = tasks.filter(task => !task.done).length
  const completedTasks = tasks.filter(task => task.done).length

  const filteredTasks = tasks.filter(task => {
    if (taskFilter === 'todo') return !task.done
    if (taskFilter === 'done') return task.done
    return true
  })

  const isOverdue = date => {
    if (!date) return false
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return new Date(`${date}T00:00:00`) < today
  }

  // Kiểm tra phiên đăng nhập
  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return
      if (error) setError(error.message)
      setSession(data?.session ?? null)
      setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!mounted) return
      setSession(newSession)
      setLoading(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Tìm workspace hiện tại
  useEffect(() => {
    if (!session) {
      setWorkspaceId(null)
      setTasks([])
      return
    }

    let cancelled = false

    const loadWorkspace = async () => {
      setWorkspaceLoading(true)
      setError('')

      const { data, error } = await supabase
        .from('workspaces')
        .select('id')
        .eq('owner_id', session.user.id)
        .limit(1)
        .maybeSingle()

      if (cancelled) return

      if (error) {
        setError(error.message)
        setWorkspaceId(null)
      } else if (data) {
        setWorkspaceId(data.id)
      } else {
        setWorkspaceId(null)
        setError(
          vi
            ? 'Tài khoản chưa có workspace. Cần tạo workspace trong Supabase trước khi sử dụng.'
            : 'ワークスペースがありません。Supabaseで作成してください。'
        )
      }

      setWorkspaceLoading(false)
    }

    loadWorkspace()

    return () => {
      cancelled = true
    }
  }, [session, vi])

  // Tải công việc
  useEffect(() => {
    if (!workspaceId) {
      setTasks([])
      return
    }

    let cancelled = false

    const loadTasks = async () => {
      const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })

      if (cancelled) return

      if (error) {
        setError(error.message)
        return
      }

      setTasks((data || []).map(task => ({
        id: task.id,
        name: task.title,
        done: task.status === 'done',
        priority: task.priority || 'medium',
        dueDate: task.due_date || '',
      })))
    }

    loadTasks()

    return () => {
      cancelled = true
    }
  }, [workspaceId])

  const handleLogin = async event => {
    event.preventDefault()
    setError('')
    setLoading(true)

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setError(error.message)
      setLoading(false)
    }
  }

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) setError(error.message)
  }

  const addTask = async () => {
    if (!newTask.trim() || saving) return

    if (!workspaceId) {
      setError(vi ? 'Chưa có workspace.' : 'ワークスペースがありません。')
      return
    }

    setSaving(true)
    setError('')

    const { data, error } = await supabase
      .from('tasks')
      .insert({
        workspace_id: workspaceId,
        created_by: session.user.id,
        title: newTask.trim(),
        priority: newPriority,
        due_date: newDueDate || null,
        status: 'todo',
      })
      .select()
      .single()

    if (error) {
      setError(error.message)
    } else {
      setTasks(current => [{
        id: data.id,
        name: data.title,
        done: false,
        priority: data.priority || 'medium',
        dueDate: data.due_date || '',
      }, ...current])

      setNewTask('')
      setNewDueDate('')
      setNewPriority('medium')
    }

    setSaving(false)
  }

  const toggleTask = async id => {
    const task = tasks.find(item => item.id === id)
    if (!task) return

    const newStatus = task.done ? 'todo' : 'done'

    const { error } = await supabase
      .from('tasks')
      .update({ status: newStatus })
      .eq('id', id)
      .eq('workspace_id', workspaceId)

    if (error) {
      setError(error.message)
      return
    }

    setTasks(current => current.map(item =>
      item.id === id ? { ...item, done: !item.done } : item
    ))
  }

  const deleteTask = async id => {
    if (!window.confirm(vi ? 'Bạn chắc chắn muốn xóa công việc này?' : 'このタスクを削除しますか？')) return

    const { error } = await supabase
      .from('tasks')
      .delete()
      .eq('id', id)
      .eq('workspace_id', workspaceId)

    if (error) {
      setError(error.message)
      return
    }

    setTasks(current => current.filter(item => item.id !== id))
  }

  const startEditingTask = task => {
    setEditingTask(task.id)
    setEditTaskName(task.name)
    setEditPriority(task.priority || 'medium')
    setEditDueDate(task.dueDate || '')
  }

  const saveEditedTask = async id => {
    if (!editTaskName.trim()) {
      setError(vi ? 'Tên công việc không được để trống.' : 'タスク名を入力してください。')
      return
    }

    const { error } = await supabase
      .from('tasks')
      .update({
        title: editTaskName.trim(),
        priority: editPriority,
        due_date: editDueDate || null,
      })
      .eq('id', id)
      .eq('workspace_id', workspaceId)

    if (error) {
      setError(error.message)
      return
    }

    setTasks(current => current.map(task =>
      task.id === id
        ? {
            ...task,
            name: editTaskName.trim(),
            priority: editPriority,
            dueDate: editDueDate,
          }
        : task
    ))

    setEditingTask(null)
    setError('')
  }

  const pageTitle = menus.find(item => item.id === page)

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="brand-mark">◈</div>
        <p>MY LIFE OS</p>
        <span>{vi ? 'Đang tải không gian của bạn...' : '読み込み中...'}</span>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="login-screen">
        <div className="login-decoration decoration-one" />
        <div className="login-decoration decoration-two" />

        <form className="login-card" onSubmit={handleLogin}>
          <div className="brand-mark">◈</div>
          <p className="eyebrow">YOUR PERSONAL SPACE</p>
          <h1>My Life OS</h1>
          <p className="login-description">
            {vi
              ? 'Một nơi để quản lý và phát triển cuộc sống của bạn.'
              : 'あなたの毎日を整理するパーソナルスペース。'}
          </p>

          <label>Email</label>
          <input
            type="email"
            placeholder="your@email.com"
            value={email}
            onChange={event => setEmail(event.target.value)}
            required
          />

          <label>{vi ? 'Mật khẩu' : 'パスワード'}</label>
          <input
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={event => setPassword(event.target.value)}
            required
          />

          {error && <div className="error-message">{error}</div>}

          <button className="primary-button login-button" type="submit">
            {vi ? 'Đăng nhập' : 'ログイン'} <span>→</span>
          </button>

          <div className="login-language">
            <button type="button" onClick={() => setLanguage(vi ? 'jp' : 'vi')}>
              🌐 {vi ? 'Tiếng Việt' : '日本語'}
            </button>
          </div>
        </form>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">◈</div>
          <div>
            <strong>My Life OS</strong>
            <span>PERSONAL WORKSPACE</span>
          </div>
        </div>

        <div className="sidebar-label">{vi ? 'KHÔNG GIAN' : 'ワークスペース'}</div>
        <div className="workspace-card">
          <div className="workspace-icon">✦</div>
          <div>
            <strong>{vi ? 'Không gian cá nhân' : '個人スペース'}</strong>
            <span>{vi ? 'Đang hoạt động' : 'アクティブ'}</span>
          </div>
          <span className="online-dot" />
        </div>

        <div className="sidebar-label menu-label">{vi ? 'MENU' : 'メニュー'}</div>
        <nav className="side-nav">
          {menus.map(item => (
            <button
              key={item.id}
              className={page === item.id ? 'nav-item active' : 'nav-item'}
              onClick={() => setPage(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{vi ? item.vi : item.jp}</span>
              {page === item.id && <span className="nav-indicator" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button className="language-button" onClick={() => setLanguage(vi ? 'jp' : 'vi')}>
            <span>◎</span> {vi ? 'Tiếng Việt' : '日本語'}
            <span className="language-arrow">↔</span>
          </button>
          <button className="logout-button" onClick={handleLogout}>
            <span>↪</span> {vi ? 'Đăng xuất' : 'ログアウト'}
          </button>
          <div className="sidebar-version">MY LIFE OS · VERSION 2.0</div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">PERSONAL DASHBOARD</p>
            <h1>
              {page === 'home'
                ? (vi ? 'Chào mừng trở lại 👋' : 'おかえりなさい 👋')
                : (vi ? pageTitle?.vi : pageTitle?.jp)}
            </h1>
          </div>

          <div className="topbar-right">
            <div className="date-display">
              <span>◷</span>
              {new Date().toLocaleDateString(vi ? 'vi-VN' : 'ja-JP', {
                weekday: 'short',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </div>
            <div className="user-avatar">
              {(session.user.email || 'U').charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        {error && <div className="error-banner">{error}</div>}

        {workspaceLoading ? (
          <div className="panel empty-state">
            {vi ? 'Đang tải không gian cá nhân...' : '読み込み中...'}
          </div>
        ) : !workspaceId ? (
          <div className="panel empty-state">
            <div className="empty-icon">◇</div>
            <h2>{vi ? 'Chưa có không gian cá nhân' : 'ワークスペースがありません'}</h2>
            <p>
              {vi
                ? 'Tài khoản đã đăng nhập nhưng chưa tìm thấy workspace trong database. Chúng ta cần kiểm tra cấu trúc bảng trước khi tạo mới.'
                : 'データベースにワークスペースが見つかりません。'}
            </p>
          </div>
        ) : (
          <>
            {page === 'home' && (
              <>
                <section className="welcome-panel">
                  <div>
                    <span className="welcome-tag">{vi ? 'THỨC DẬY VÀ BẮT ĐẦU' : 'NEW DAY, NEW FOCUS'}</span>
                    <h2>{vi ? 'Mỗi ngày, tiến thêm một bước.' : '毎日、一歩ずつ前へ。'}</h2>
                    <p>
                      {vi
                        ? 'Tập trung vào những điều quan trọng nhất của bạn hôm nay.'
                        : '今日、本当に大切なことに集中しましょう。'}
                    </p>
                  </div>
                  <div className="welcome-symbol">✦</div>
                </section>

                <section className="stats-grid">
                  <div className="stat-card">
                    <div className="stat-top">
                      <span>{vi ? 'CÔNG VIỆC CÒN LẠI' : '未完了タスク'}</span>
                      <span className="stat-icon blue-icon">✓</span>
                    </div>
                    <strong>{remainingTasks}</strong>
                    <small>{vi ? 'Việc cần hoàn thành' : '残りのタスク'}</small>
                  </div>

                  <div className="stat-card">
                    <div className="stat-top">
                      <span>{vi ? 'ĐÃ HOÀN THÀNH' : '完了タスク'}</span>
                      <span className="stat-icon green-icon">↗</span>
                    </div>
                    <strong>{completedTasks}</strong>
                    <small>{vi ? 'Việc đã hoàn thành' : '完了したタスク'}</small>
                  </div>

                  <div className="stat-card">
                    <div className="stat-top">
                      <span>{vi ? 'TỶ LỆ HOÀN THÀNH' : '達成率'}</span>
                      <span className="stat-icon purple-icon">◎</span>
                    </div>
                    <strong>
                      {tasks.length
                        ? `${Math.round(completedTasks / tasks.length * 100)}%`
                        : '0%'}
                    </strong>
                    <small>{vi ? 'Tiến độ công việc' : 'タスクの進捗'}</small>
                  </div>
                </section>

                <section className="panel task-panel">
                  <div className="panel-heading">
                    <div>
                      <p className="eyebrow">{vi ? 'YOUR FOCUS' : 'YOUR FOCUS'}</p>
                      <h2>{vi ? 'Công việc của bạn' : 'あなたのタスク'}</h2>
                    </div>
                    <button className="text-button" onClick={() => setPage('tasks')}>
                      {vi ? 'Xem tất cả' : 'すべて見る'} →
                    </button>
                  </div>

                  <TaskList
                    tasks={tasks.slice(0, 5)}
                    vi={vi}
                    editingTask={editingTask}
                    editTaskName={editTaskName}
                    setEditTaskName={setEditTaskName}
                    editPriority={editPriority}
                    setEditPriority={setEditPriority}
                    editDueDate={editDueDate}
                    setEditDueDate={setEditDueDate}
                    startEditingTask={startEditingTask}
                    saveEditedTask={saveEditedTask}
                    setEditingTask={setEditingTask}
                    toggleTask={toggleTask}
                    deleteTask={deleteTask}
                    isOverdue={isOverdue}
                  />

                  <TaskForm
                    vi={vi}
                    newTask={newTask}
                    setNewTask={setNewTask}
                    newPriority={newPriority}
                    setNewPriority={setNewPriority}
                    newDueDate={newDueDate}
                    setNewDueDate={setNewDueDate}
                    addTask={addTask}
                    saving={saving}
                  />
                </section>
              </>
            )}

            {page === 'tasks' && (
              <section className="panel task-panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">TASK MANAGEMENT</p>
                    <h2>{vi ? 'Tất cả công việc' : 'すべてのタスク'}</h2>
                  </div>
                  <span className="task-count">{tasks.length} {vi ? 'công việc' : 'タスク'}</span>
                </div>

                <div className="task-filters">
                  {[
                    ['all', vi ? 'Tất cả' : 'すべて'],
                    ['todo', vi ? 'Chưa hoàn thành' : '未完了'],
                    ['done', vi ? 'Đã hoàn thành' : '完了'],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      className={taskFilter === value ? 'selected' : ''}
                      onClick={() => setTaskFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <TaskList
                  tasks={filteredTasks}
                  vi={vi}
                  editingTask={editingTask}
                  editTaskName={editTaskName}
                  setEditTaskName={setEditTaskName}
                  editPriority={editPriority}
                  setEditPriority={setEditPriority}
                  editDueDate={editDueDate}
                  setEditDueDate={setEditDueDate}
                  startEditingTask={startEditingTask}
                  saveEditedTask={saveEditedTask}
                  setEditingTask={setEditingTask}
                  toggleTask={toggleTask}
                  deleteTask={deleteTask}
                  isOverdue={isOverdue}
                />

                <TaskForm
                  vi={vi}
                  newTask={newTask}
                  setNewTask={setNewTask}
                  newPriority={newPriority}
                  setNewPriority={setNewPriority}
                  newDueDate={newDueDate}
                  setNewDueDate={setNewDueDate}
                  addTask={addTask}
                  saving={saving}
                />
              </section>
            )}

            {!['home', 'tasks'].includes(page) && (
              <section className="panel coming-soon">
                <div className="empty-icon">✦</div>
                <p className="eyebrow">COMING NEXT</p>
                <h2>{vi ? pageTitle?.vi : pageTitle?.jp}</h2>
                <p>
                  {vi
                    ? 'Phân hệ này sẽ được xây dựng và kết nối Supabase trong các bước tiếp theo.'
                    : 'この機能は次のステップで実装します。'}
                </p>
              </section>
            )}
          </>
        )}

        <footer className="main-footer">
          <span>◈ MY LIFE OS</span>
          <span>DESIGNED FOR YOUR LIFE</span>
        </footer>
      </main>
    </div>
  )
}

function TaskForm({
  vi,
  newTask,
  setNewTask,
  newPriority,
  setNewPriority,
  newDueDate,
  setNewDueDate,
  addTask,
  saving,
}) {
  return (
    <div className="task-form">
      <select value={newPriority} onChange={event => setNewPriority(event.target.value)}>
        <option value="high">{vi ? 'Ưu tiên cao' : '高優先'}</option>
        <option value="medium">{vi ? 'Trung bình' : '中'}</option>
        <option value="low">{vi ? 'Thấp' : '低'}</option>
      </select>
      <input
        type="date"
        value={newDueDate}
        onChange={event => setNewDueDate(event.target.value)}
      />
      <input
        className="task-name-input"
        value={newTask}
        onChange={event => setNewTask(event.target.value)}
        onKeyDown={event => event.key === 'Enter' && addTask()}
        placeholder={vi ? 'Bạn cần làm gì hôm nay?' : '今日何をしますか？'}
      />
      <button className="primary-button add-button" onClick={addTask} disabled={saving}>
        {saving ? '...' : '+'}
      </button>
    </div>
  )
}

function TaskList({
  tasks,
  vi,
  editingTask,
  editTaskName,
  setEditTaskName,
  editPriority,
  setEditPriority,
  editDueDate,
  setEditDueDate,
  startEditingTask,
  saveEditedTask,
  setEditingTask,
  toggleTask,
  deleteTask,
  isOverdue,
}) {
  if (!tasks.length) {
    return (
      <div className="empty-tasks">
        <span>✦</span>
        <p>{vi ? 'Chưa có công việc nào. Hãy thêm việc đầu tiên nhé!' : 'タスクはまだありません。'}</p>
      </div>
    )
  }

  return (
    <div className="task-list">
      {tasks.map(task => (
        <div className="task-row" key={task.id}>
          {editingTask === task.id ? (
            <div className="task-edit-form">
              <input
                value={editTaskName}
                onChange={event => setEditTaskName(event.target.value)}
                placeholder={vi ? 'Tên công việc' : 'タスク名'}
              />
              <select value={editPriority} onChange={event => setEditPriority(event.target.value)}>
                <option value="high">{vi ? 'Cao' : '高'}</option>
                <option value="medium">{vi ? 'Trung bình' : '中'}</option>
                <option value="low">{vi ? 'Thấp' : '低'}</option>
              </select>
              <input
                type="date"
                value={editDueDate}
                onChange={event => setEditDueDate(event.target.value)}
              />
              <button onClick={() => saveEditedTask(task.id)}>{vi ? 'Lưu' : '保存'}</button>
              <button className="cancel-edit" onClick={() => setEditingTask(null)}>
                {vi ? 'Hủy' : 'キャンセル'}
              </button>
            </div>
          ) : (
            <>
              <label className="task-main">
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={() => toggleTask(task.id)}
                />
                <span className={task.done ? 'task-name completed' : 'task-name'}>
                  {task.name}
                </span>
              </label>

              <div className="task-meta">
                {task.dueDate && (
                  <span className={`due-date ${!task.done && isOverdue(task.dueDate) ? 'overdue' : ''}`}>
                    {task.dueDate}
                  </span>
                )}
                <span className={`priority ${task.priority}`}>
                  {task.priority === 'high'
                    ? (vi ? 'Cao' : '高')
                    : task.priority === 'low'
                      ? (vi ? 'Thấp' : '低')
                      : (vi ? 'Trung bình' : '中')}
                </span>
              </div>

              <div className="task-actions">
                <button className="edit-task" onClick={() => startEditingTask(task)}>
                  {vi ? 'Sửa' : '編集'}
                </button>
                <button className="delete-task" onClick={() => deleteTask(task.id)}>×</button>
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  )
}

export default App
