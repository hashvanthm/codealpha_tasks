# CodeAlpha Task 3: Project Management Tool

A Trello-style collaborative tool with projects, task boards, assignments and task comments.

## Features
- User registration and login (JWT and bcrypt)
- Create group projects and add teammates by email
- Project board with To Do, In Progress and Done columns
- Create tasks, assign them to team members and move them between columns
- Comments on every task
- Board refreshes every 5 seconds so teammates see changes
- Only project members can view or change a project
- SQLite database for users, projects, members, tasks and comments

## Tech stack
HTML, CSS, JavaScript, Node.js, Express.js, SQLite (better-sqlite3)

## How to run
npm install
npm start

Open http://localhost:4000. Register two accounts, create a project with the first and add the second by email.

## API
| Method | Route | Description |
|--------|-------|-------------|
| POST | /api/auth/register, /api/auth/login | Account access |
| GET, POST | /api/projects | My projects, create project |
| GET | /api/projects/:id | Project with members and tasks |
| POST | /api/projects/:id/members | Add a teammate by email |
| POST | /api/projects/:id/tasks | Create a task |
| PATCH | /api/tasks/:id | Change status or assignee |
| DELETE | /api/tasks/:id | Delete a task |
| GET, POST | /api/tasks/:id/comments | Task comments |
