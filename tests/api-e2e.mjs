import assert from 'node:assert/strict';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3099').replace(/\/+$/, '');

function createClient(name) {
  const cookies = new Map();

  function updateCookies(res) {
    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : res.headers.get('set-cookie')
          ? [res.headers.get('set-cookie')]
          : [];

    for (const raw of setCookies) {
      const firstPart = raw.split(';')[0] ?? '';
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      const lower = raw.toLowerCase();
      if (!val || lower.includes('max-age=0')) {
        cookies.delete(key);
      } else {
        cookies.set(key, val);
      }
    }
  }

  function cookieHeader() {
    if (cookies.size === 0) return undefined;
    return Array.from(cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    const cookie = cookieHeader();
    if (cookie) headers.set('Cookie', cookie);
    if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
      body:
        options.body && typeof options.body === 'object' && !(options.body instanceof FormData)
          ? JSON.stringify(options.body)
          : options.body,
    });
    updateCookies(res);
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, text, json };
  }

  async function openSSE(path, signal) {
    const headers = new Headers({ Accept: 'text/event-stream' });
    const cookie = cookieHeader();
    if (cookie) headers.set('Cookie', cookie);
    const res = await fetch(`${BASE_URL}${path}`, { headers, signal });
    assert.equal(res.status, 200, `[${name}] SSE expected 200, got ${res.status}`);
    assert.ok(
      res.headers.get('content-type')?.includes('text/event-stream'),
      `[${name}] SSE content-type mismatch`
    );
    return res;
  }

  return { name, request, openSSE, cookies };
}

async function waitForSSEEvent(reader, decoder, state, predicate, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    // Drain any buffered events first
    const parts = state.buffer.split('\n\n');
    state.buffer = parts.pop() ?? '';
    for (const chunk of parts) {
      for (const line of chunk.split('\n')) {
        if (line.startsWith('data:')) {
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;
          const evt = JSON.parse(payloadStr);
          if (predicate(evt)) return evt;
        }
      }
    }

    const remaining = Math.max(1, deadline - Date.now());
    const readPromise = reader.read();
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Timed out waiting for SSE event after ${timeoutMs}ms`)), remaining)
    );
    const { value, done } = await Promise.race([readPromise, timeoutPromise]);
    if (done) {
      throw new Error('SSE stream closed unexpectedly before expected event arrived');
    }
    state.buffer += decoder.decode(value, { stream: true });
  }

  throw new Error(`Timed out waiting for SSE event after ${timeoutMs}ms`);
}

async function run() {
  const results = [];
  const step = async (label, fn) => {
    await fn();
    results.push(label);
    console.log(`  [PASS] ${label}`);
  };

  const anon = createClient('anon');
  const leader = createClient('leader-minh');
  const member = createClient('member-lan');
  const qaUserClient = createClient('qa-user');

  let minhUser;
  let lanUser;
  let qaUser;
  const qaEmail = `qa.e2e.${Date.now()}@fieldboard.vn`;
  let createdProjectId;
  let createdColumns = [];
  let task1, task2, task3;

  // 1. Auth flows
  await step('Auth: unauthenticated /api/auth/me -> null & /api/dashboard -> 401', async () => {
    const me = await anon.request('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.json?.user, null);

    const dash = await anon.request('/api/dashboard');
    assert.equal(dash.status, 401);
  });

  await step('Auth: invalid login returns 401', async () => {
    const res = await anon.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'minh@fieldboard.vn', password: 'wrong-password' },
    });
    assert.equal(res.status, 401);
  });

  await step('Auth: login leader (minh) & member (lan) in separate cookie jars', async () => {
    const resMinh = await leader.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'minh@fieldboard.vn', password: '123456' },
    });
    assert.equal(resMinh.status, 200);
    assert.equal(resMinh.json?.user?.email, 'minh@fieldboard.vn');
    minhUser = resMinh.json.user;

    const resLan = await member.request('/api/auth/login', {
      method: 'POST',
      body: { email: 'lan@fieldboard.vn', password: '123456' },
    });
    assert.equal(resLan.status, 200);
    assert.equal(resLan.json?.user?.email, 'lan@fieldboard.vn');
    lanUser = resLan.json.user;

    const meMinh = await leader.request('/api/auth/me');
    const meLan = await member.request('/api/auth/me');
    assert.equal(meMinh.json?.user?.id, minhUser.id);
    assert.equal(meLan.json?.user?.id, lanUser.id);
  });

  await step('Auth: register new user, verify session, logout, and re-login', async () => {
    const reg = await qaUserClient.request('/api/auth/register', {
      method: 'POST',
      body: {
        email: qaEmail,
        password: 'qaPassword123',
        fullName: 'QA Automated User',
        roleTitle: 'Kiểm thử tự động',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json?.user?.email, qaEmail);
    qaUser = reg.json.user;

    const meBeforeLogout = await qaUserClient.request('/api/auth/me');
    assert.equal(meBeforeLogout.json?.user?.id, qaUser.id);

    const logout = await qaUserClient.request('/api/auth/logout', { method: 'POST' });
    assert.equal(logout.status, 200);
    assert.equal(logout.json?.ok, true);

    const meAfterLogout = await qaUserClient.request('/api/auth/me');
    assert.equal(meAfterLogout.json?.user, null);

    const loginAgain = await qaUserClient.request('/api/auth/login', {
      method: 'POST',
      body: { email: qaEmail, password: 'qaPassword123' },
    });
    assert.equal(loginAgain.status, 200);
    assert.equal(loginAgain.json?.user?.id, qaUser.id);
  });

  // 2. Dashboard
  await step('Dashboard: GET /api/dashboard returns KPIs, projects, assignedToMe, delegatedByMe', async () => {
    const res = await leader.request('/api/dashboard');
    assert.equal(res.status, 200);
    const d = res.json;
    assert.equal(d.user?.id, minhUser.id);
    assert.equal(typeof d.kpis?.inProgress, 'number');
    assert.equal(typeof d.kpis?.dueSoonOrOverdue, 'number');
    assert.equal(typeof d.kpis?.completed, 'number');
    assert.equal(typeof d.kpis?.totalProjects, 'number');
    assert.ok(Array.isArray(d.projects) && d.projects.length >= 2);
    assert.ok(Array.isArray(d.assignedToMe));
    assert.ok(Array.isArray(d.delegatedByMe));
  });

  // 3. Projects & RBAC
  await step('Projects: leader creates project with 4 default columns', async () => {
    const res = await leader.request('/api/projects', {
      method: 'POST',
      body: {
        name: 'E2E Test Studio Project',
        description: 'Automated QA project verification',
        cover: '/covers/monolith-study.svg',
      },
    });
    assert.equal(res.status, 201);
    createdProjectId = res.json?.project?.id;
    createdColumns = res.json?.columns ?? [];
    assert.ok(createdProjectId);
    assert.equal(createdColumns.length, 4);
    assert.deepEqual(
      createdColumns.map((c) => c.title),
      ['Cần làm', 'Đang làm', 'Chờ duyệt', 'Hoàn thành']
    );
  });

  await step('Members: leader invites lan and newly registered QA user', async () => {
    const invLan = await leader.request(`/api/projects/${createdProjectId}/members`, {
      method: 'POST',
      body: { email: 'lan@fieldboard.vn', role: 'member' },
    });
    assert.equal(invLan.status, 201);

    const invQa = await leader.request(`/api/projects/${createdProjectId}/members`, {
      method: 'POST',
      body: { email: qaEmail, role: 'member' },
    });
    assert.equal(invQa.status, 201);
    assert.equal(invQa.json?.members?.length, 3);
  });

  await step('RBAC: member gets 403 on project DELETE/PATCH, members POST/PATCH/DELETE, columns POST/PATCH/DELETE, task DELETE', async () => {
    const delProj = await member.request(`/api/projects/${createdProjectId}`, { method: 'DELETE' });
    assert.equal(delProj.status, 403);

    const patchProj = await member.request(`/api/projects/${createdProjectId}`, {
      method: 'PATCH',
      body: { name: 'Hacked' },
    });
    assert.equal(patchProj.status, 403);

    const postMem = await member.request(`/api/projects/${createdProjectId}/members`, {
      method: 'POST',
      body: { email: 'hung@fieldboard.vn', role: 'member' },
    });
    assert.equal(postMem.status, 403);

    const patchMem = await member.request(`/api/projects/${createdProjectId}/members`, {
      method: 'PATCH',
      body: { userId: qaUser.id, role: 'leader' },
    });
    assert.equal(patchMem.status, 403);

    const delMem = await member.request(
      `/api/projects/${createdProjectId}/members?userId=${encodeURIComponent(qaUser.id)}`,
      { method: 'DELETE' }
    );
    assert.equal(delMem.status, 403);

    const postCol = await member.request(`/api/projects/${createdProjectId}/columns`, {
      method: 'POST',
      body: { title: 'Unauthorized Col' },
    });
    assert.equal(postCol.status, 403);

    const patchCol = await member.request(`/api/columns/${createdColumns[0].id}`, {
      method: 'PATCH',
      body: { title: 'Renamed by Member' },
    });
    assert.equal(patchCol.status, 403);

    const delCol = await member.request(`/api/columns/${createdColumns[0].id}`, {
      method: 'DELETE',
    });
    assert.equal(delCol.status, 403);
  });

  // 4. Kanban & Fractional Indexing
  await step('Kanban & Fractional Indexing: create 3 tasks, move across positions & columns, verify persisted order', async () => {
    const col1 = createdColumns[0];
    const col2 = createdColumns[1];

    const r1 = await leader.request(`/api/projects/${createdProjectId}/tasks`, {
      method: 'POST',
      body: { title: 'Task One', columnId: col1.id, position: 1000, priority: 'medium' },
    });
    assert.equal(r1.status, 201);
    task1 = r1.json.task;

    const r2 = await leader.request(`/api/projects/${createdProjectId}/tasks`, {
      method: 'POST',
      body: { title: 'Task Two', columnId: col1.id, position: 2000, priority: 'high' },
    });
    assert.equal(r2.status, 201);
    task2 = r2.json.task;

    const r3 = await leader.request(`/api/projects/${createdProjectId}/tasks`, {
      method: 'POST',
      body: { title: 'Task Three', columnId: col1.id, position: 3000, priority: 'urgent' },
    });
    assert.equal(r3.status, 201);
    task3 = r3.json.task;

    // Member tries deleting task1 -> 403
    const memberDelTask = await member.request(`/api/tasks/${task1.id}`, { method: 'DELETE' });
    assert.equal(memberDelTask.status, 403);

    // Move task3 between task1 (1000) and task2 (2000) -> position 1500
    const m1 = await leader.request(`/api/tasks/${task3.id}/move`, {
      method: 'PATCH',
      body: { columnId: col1.id, position: 1500 },
    });
    assert.equal(m1.status, 200);
    assert.equal(m1.json.task.position, 1500);

    // Move task2 into col2 at fractional position 500.25
    const m2 = await leader.request(`/api/tasks/${task2.id}/move`, {
      method: 'PATCH',
      body: { columnId: col2.id, position: 500.25 },
    });
    assert.equal(m2.status, 200);
    assert.equal(m2.json.task.columnId, col2.id);
    assert.equal(m2.json.task.position, 500.25);

    const detail = await leader.request(`/api/projects/${createdProjectId}`);
    assert.equal(detail.status, 200);
    const tasks = detail.json.tasks;
    const col1Tasks = tasks.filter((t) => t.columnId === col1.id).sort((a, b) => a.position - b.position);
    const col2Tasks = tasks.filter((t) => t.columnId === col2.id).sort((a, b) => a.position - b.position);
    assert.deepEqual(
      col1Tasks.map((t) => t.id),
      [task1.id, task3.id]
    );
    assert.equal(col1Tasks[1].position, 1500);
    assert.deepEqual(
      col2Tasks.map((t) => t.id),
      [task2.id]
    );
    assert.equal(col2Tasks[0].position, 500.25);
  });

  await step('Columns CRUD (leader): create, rename, delete column', async () => {
    const colRes = await leader.request(`/api/projects/${createdProjectId}/columns`, {
      method: 'POST',
      body: { title: 'Kho lưu trữ' },
    });
    assert.equal(colRes.status, 201);
    const tempColId = colRes.json.column.id;

    const patchRes = await leader.request(`/api/columns/${tempColId}`, {
      method: 'PATCH',
      body: { title: 'Lưu trữ tạm' },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.column.title, 'Lưu trữ tạm');

    const delRes = await leader.request(`/api/columns/${tempColId}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
  });

  // 5. Delegation
  await step('Delegation: assign multiple members, verify assignedBy and dashboard assignedToMe/delegatedByMe', async () => {
    const assignRes = await leader.request(`/api/tasks/${task1.id}/assignees`, {
      method: 'PUT',
      body: { userIds: [lanUser.id, qaUser.id] },
    });
    assert.equal(assignRes.status, 200);
    assert.equal(assignRes.json.assignees.length, 2);
    for (const a of assignRes.json.assignees) {
      assert.equal(a.assignedBy, minhUser.id);
      assert.equal(a.assignedByName, minhUser.fullName);
    }

    const lanDash = await member.request('/api/dashboard');
    assert.equal(lanDash.status, 200);
    assert.ok(
      lanDash.json.assignedToMe.some((t) => t.id === task1.id),
      'Task1 must appear in lan assignedToMe'
    );

    const minhDash = await leader.request('/api/dashboard');
    assert.equal(minhDash.status, 200);
    assert.ok(
      minhDash.json.delegatedByMe.some((t) => t.id === task1.id),
      'Task1 must appear in minh delegatedByMe'
    );
  });

  // 6. Task PATCH, Checklists, Comments, Activity Logs
  await step('Task PATCH, Checklists CRUD, Comments CRUD, and Activity Logs verification', async () => {
    const patchTask = await member.request(`/api/tasks/${task1.id}`, {
      method: 'PATCH',
      body: {
        title: 'Task One Updated',
        description: 'Detailed studio specification',
        priority: 'urgent',
        labels: ['UI', 'QA'],
        cover: '/covers/type-specimen.svg',
        dueDate: '2026-12-15',
      },
    });
    assert.equal(patchTask.status, 200);
    assert.equal(patchTask.json.task.title, 'Task One Updated');
    assert.deepEqual(patchTask.json.task.labels, ['UI', 'QA']);
    assert.equal(patchTask.json.task.cover, '/covers/type-specimen.svg');

    // Checklist CRUD
    const clAdd = await member.request(`/api/tasks/${task1.id}/checklists`, {
      method: 'POST',
      body: { content: 'Verify contrast ratio' },
    });
    assert.equal(clAdd.status, 201);
    const clId = clAdd.json.item.id;
    assert.equal(clAdd.json.item.isDone, false);

    const clPatch = await member.request(`/api/checklists/${clId}`, {
      method: 'PATCH',
      body: { isDone: true, content: 'Verify contrast ratio >= 4.5:1' },
    });
    assert.equal(clPatch.status, 200);
    assert.equal(clPatch.json.item.isDone, true);
    assert.equal(clPatch.json.item.content, 'Verify contrast ratio >= 4.5:1');

    const clDel = await member.request(`/api/checklists/${clId}`, { method: 'DELETE' });
    assert.equal(clDel.status, 200);

    // Comments CRUD
    const cMinh = await leader.request(`/api/tasks/${task1.id}/comments`, {
      method: 'POST',
      body: { content: 'Leader review note' },
    });
    assert.equal(cMinh.status, 201);
    const minhCommentId = cMinh.json.comment.id;

    const cLan = await member.request(`/api/tasks/${task1.id}/comments`, {
      method: 'POST',
      body: { content: 'Member progress update' },
    });
    assert.equal(cLan.status, 201);
    const lanCommentId = cLan.json.comment.id;

    // Member cannot delete leader's comment
    const forbiddenCommentDel = await member.request(`/api/comments/${minhCommentId}`, {
      method: 'DELETE',
    });
    assert.equal(forbiddenCommentDel.status, 403);

    // Member can delete own comment
    const lanCommentDel = await member.request(`/api/comments/${lanCommentId}`, {
      method: 'DELETE',
    });
    assert.equal(lanCommentDel.status, 200);

    // Activity logs recorded
    const actRes = await leader.request(`/api/projects/${createdProjectId}/activities?limit=50`);
    assert.equal(actRes.status, 200);
    const actions = new Set(actRes.json.activities.map((a) => a.action));
    for (const expectedAction of [
      'project.created',
      'member.added',
      'task.created',
      'task.moved',
      'task.assigned',
      'task.updated',
      'checklist.added',
      'checklist.updated',
      'checklist.deleted',
      'comment.created',
      'comment.deleted',
    ]) {
      assert.ok(actions.has(expectedAction), `Missing activity action "${expectedAction}"`);
    }
  });

  // 7. SSE Realtime
  await step('SSE Realtime: live task:moved event received within 5s', async () => {
    const ac = new AbortController();
    const sseRes = await member.openSSE(`/api/projects/${createdProjectId}/events`, ac.signal);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    const state = { buffer: '' };

    try {
      const connectedEvt = await waitForSSEEvent(
        reader,
        decoder,
        state,
        (e) => e.type === 'connected',
        5000
      );
      assert.equal(connectedEvt.projectId, createdProjectId);

      // Trigger task move from leader client while member listens
      const movePromise = leader.request(`/api/tasks/${task3.id}/move`, {
        method: 'PATCH',
        body: { columnId: createdColumns[2].id, position: 777.5 },
      });

      const liveEvt = await waitForSSEEvent(
        reader,
        decoder,
        state,
        (e) => e.type === 'task:moved' && e.payload?.id === task3.id,
        5000
      );

      const moveRes = await movePromise;
      assert.equal(moveRes.status, 200);
      assert.equal(liveEvt.payload.columnId, createdColumns[2].id);
      assert.equal(liveEvt.payload.position, 777.5);
    } finally {
      ac.abort();
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
    }
  });

  // 8. Leader deletes task & project cleanup
  await step('Cleanup: leader deletes task3 and deletes test project (200)', async () => {
    const delTask = await leader.request(`/api/tasks/${task3.id}`, { method: 'DELETE' });
    assert.equal(delTask.status, 200);

    const delProj = await leader.request(`/api/projects/${createdProjectId}`, { method: 'DELETE' });
    assert.equal(delProj.status, 200);
    assert.equal(delProj.json?.ok, true);

    const afterGet = await leader.request(`/api/projects/${createdProjectId}`);
    assert.ok(afterGet.status === 403 || afterGet.status === 404);
  });

  console.log(`\nAll ${results.length} API E2E checks PASSED against ${BASE_URL}.`);
}

run().catch((err) => {
  console.error('\nAPI E2E FAILED:', err);
  process.exit(1);
});
