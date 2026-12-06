import os
import json
import sqlite3
import hashlib
import secrets
from datetime import datetime
from flask import Flask, request, jsonify, send_from_directory
from werkzeug.utils import secure_filename

try:
    import psycopg2
    from psycopg2.extras import RealDictCursor
except ImportError:
    psycopg2 = None

app = Flask(__name__, static_folder='static', static_url_path='')
app.config['MAX_CONTENT_LENGTH'] = 300 * 1024 * 1024

DATABASE_URL = os.environ.get('DATABASE_URL', '').strip()
USE_POSTGRES = bool(DATABASE_URL and psycopg2)

UPLOAD_FOLDER = 'uploads'
os.makedirs(UPLOAD_FOLDER, exist_ok=True)


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode('utf-8')).hexdigest()


def get_conn():
    if USE_POSTGRES:
        url = DATABASE_URL.replace('postgres://', 'postgresql://', 1)
        return psycopg2.connect(url, cursor_factory=RealDictCursor)
    conn = sqlite3.connect('database.db')
    conn.row_factory = sqlite3.Row
    return conn


def q(sql: str) -> str:
    return sql.replace('?', '%s') if USE_POSTGRES else sql


def init_db():
    conn = get_conn()
    cur = conn.cursor()

    tables = [
        '''CREATE TABLE IF NOT EXISTS admins (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL
        )''',
        '''CREATE TABLE IF NOT EXISTS competitions (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            image TEXT,
            description TEXT NOT NULL,
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            attachment_url TEXT,
            status TEXT NOT NULL
        )''',
        '''CREATE TABLE IF NOT EXISTS winners (
            id TEXT PRIMARY KEY,
            competition_id TEXT NOT NULL,
            rank INTEGER NOT NULL,
            full_name TEXT NOT NULL,
            grade TEXT NOT NULL,
            school TEXT NOT NULL,
            score TEXT,
            project_title TEXT
        )''',
        '''CREATE TABLE IF NOT EXISTS submissions (
            id TEXT PRIMARY KEY,
            tracking_code TEXT UNIQUE NOT NULL,
            competition_id TEXT NOT NULL,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            student_class TEXT NOT NULL,
            school_name TEXT NOT NULL,
            notes TEXT,
            file_name TEXT,
            saved_file_name TEXT,
            file_size INTEGER DEFAULT 0,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            replies_json TEXT DEFAULT '[]'
        )''',
        '''CREATE TABLE IF NOT EXISTS announcements (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            date TEXT NOT NULL
        )'''
    ]

    for ddl in tables:
        cur.execute(ddl)

    # تنظیم قطعی نام کاربری admin و رمز عبور 139224 در هر بار روشن شدن سرور
    default_hash = hash_password('139224')
    cur.execute(q("SELECT id FROM admins WHERE username = ?"), ('admin',))
    existing_admin = cur.fetchone()

    if existing_admin:
        cur.execute(
            q("UPDATE admins SET password_hash = ?, role = ? WHERE username = ?"),
            (default_hash, 'super_admin', 'admin')
        )
    else:
        cur.execute(
            q("INSERT INTO admins (id, name, username, password_hash, role) VALUES (?, ?, ?, ?, ?)"),
            ('adm-1', 'مدیر ارشد انجمن', 'admin', default_hash, 'super_admin')
        )

    cur.execute("SELECT COUNT(*) AS cnt FROM competitions")
    c_row = cur.fetchone()
    c_count = c_row['cnt'] if isinstance(c_row, dict) else c_row[0]

    if c_count == 0:
        cur.execute(
            q("""INSERT INTO competitions (id, title, image, description, start_date, end_date, attachment_url, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)"""),
            (
                'comp-101',
                'لیگ طراحی ربات مسیریاب هوشمند (Line Follower)',
                '',
                'طراحی الگوریتم کنترل PID و نقشه شماتیک ربات مسیریاب هوشمند ویژه دانش‌آموزان انرژی اتمی بندرعباس.',
                '۱۴۰۵/۰۹/۰۵',
                '۱۴۰۵/۱۰/۱۵',
                '',
                'active'
            )
        )

    conn.commit()
    cur.close()
    conn.close()


init_db()


@app.route('/')
def index():
    return send_from_directory('static', 'index.html')


@app.route('/api/public-data', methods=['GET'])
def get_public_data():
    conn = get_conn()
    cur = conn.cursor()

    cur.execute("SELECT * FROM competitions")
    comps = [dict(r) for r in cur.fetchall()]

    cur.execute("SELECT * FROM winners ORDER BY rank ASC")
    winners = [dict(r) for r in cur.fetchall()]

    cur.execute("SELECT * FROM announcements")
    anns = [dict(r) for r in cur.fetchall()]

    cur.execute("SELECT COUNT(*) AS cnt FROM submissions")
    s_row = cur.fetchone()
    sub_count = s_row['cnt'] if isinstance(s_row, dict) else s_row[0]

    cur.close()
    conn.close()

    return jsonify({
        'dbMode': 'Neon Cloud PostgreSQL' if USE_POSTGRES else 'Local SQLite',
        'competitions': [{
            'id': c['id'], 'title': c['title'], 'image': c['image'],
            'description': c['description'], 'startDate': c['start_date'],
            'endDate': c['end_date'], 'attachmentUrl': c['attachment_url'],
            'status': c['status']
        } for c in comps],
        'winners': [{
            'id': w['id'], 'competitionId': w['competition_id'], 'rank': w['rank'],
            'fullName': w['full_name'], 'grade': w['grade'], 'school': w['school'],
            'score': w['score'], 'projectTitle': w['project_title']
        } for w in winners],
        'announcements': anns,
        'submissionsCount': sub_count
    })


@app.route('/api/submissions', methods=['POST'])
def create_submission():
    first_name = request.form.get('firstName', '').strip()
    last_name = request.form.get('lastName', '').strip()
    student_class = request.form.get('studentClass', '').strip()
    school_name = request.form.get('schoolName', '').strip()
    notes = request.form.get('notes', '').strip()
    competition_id = request.form.get('competitionId', '').strip()

    if not all([first_name, last_name, student_class, school_name, competition_id]):
        return jsonify({'error': 'تمام فیلدهای اجباری را پر کنید'}), 400

    file = request.files.get('file')
    file_name = None
    saved_file_name = None
    file_size = 0

    if file and file.filename:
        safe_name = secure_filename(file.filename)
        if safe_name.lower().endswith(('.exe', '.bat', '.cmd', '.sh', '.msi')):
            return jsonify({'error': 'فرمت فایل مجاز نیست'}), 400
        saved_file_name = f"{secrets.token_hex(8)}_{safe_name}"
        file_path = os.path.join(UPLOAD_FOLDER, saved_file_name)
        file.save(file_path)
        file_name = file.filename
        file_size = os.path.getsize(file_path)

    tracking_code = f"AER-{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}"
    now_str = datetime.now().strftime('%Y/%m/%d - %H:%M')
    sub_id = f"sub-{secrets.token_hex(6)}"

    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        q("""INSERT INTO submissions
             (id, tracking_code, competition_id, first_name, last_name, student_class, school_name, notes,
              file_name, saved_file_name, file_size, status, created_at, updated_at, replies_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"""),
        (sub_id, tracking_code, competition_id, first_name, last_name, student_class, school_name,
         notes, file_name, saved_file_name, file_size, 'جدید', now_str, now_str, '[]')
    )
    conn.commit()
    cur.close()
    conn.close()

    return jsonify({'trackingCode': tracking_code})


@app.route('/api/track/<code>', methods=['GET'])
def track_submission(code):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(q("SELECT * FROM submissions WHERE UPPER(tracking_code) = ?"), (code.upper(),))
    row = cur.fetchone()
    if not row:
        cur.close()
        conn.close()
        return jsonify({'found': False}), 404

    row = dict(row)
    cur.execute(q("SELECT title FROM competitions WHERE id = ?"), (row['competition_id'],))
    comp = cur.fetchone()
    cur.close()
    conn.close()

    comp_title = dict(comp)['title'] if comp else 'نامشخص'
    return jsonify({
        'found': True,
        'competitionTitle': comp_title,
        'firstName': row['first_name'],
        'lastName': row['last_name'],
        'studentClass': row['student_class'],
        'status': row['status'],
        'updatedAt': row['updated_at'],
        'replies': json.loads(row['replies_json'] or '[]')
    })


@app.route('/uploads/<path:filename>')
def download_upload(filename):
    return send_from_directory(UPLOAD_FOLDER, filename, as_attachment=True)


@app.route('/api/admin/login', methods=['POST'])
def admin_login():
    data = request.json or {}
    username = data.get('username', '').strip()
    password = data.get('password', '').strip()
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        q("SELECT id, name, username, role FROM admins WHERE username = ? AND password_hash = ?"),
        (username, hash_password(password))
    )
    admin = cur.fetchone()
    cur.close()
    conn.close()
    if not admin:
        return jsonify({'error': 'نام کاربری یا رمز عبور اشتباه است'}), 401
    return jsonify(dict(admin))


@app.route('/api/admin/all', methods=['GET'])
def admin_get_all():
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT * FROM submissions")
    subs = [dict(r) for r in cur.fetchall()]
    cur.close()
    conn.close()

    formatted_subs = [{
        'id': s['id'], 'trackingCode': s['tracking_code'], 'competitionId': s['competition_id'],
        'firstName': s['first_name'], 'lastName': s['last_name'], 'studentClass': s['student_class'],
        'schoolName': s['school_name'], 'notes': s['notes'], 'fileName': s['file_name'],
        'savedFileName': s['saved_file_name'], 'fileSize': s['file_size'], 'status': s['status'],
        'createdAt': s['created_at'], 'updatedAt': s['updated_at'],
        'replies': json.loads(s['replies_json'] or '[]')
    } for s in reversed(subs)]

    return jsonify({'submissions': formatted_subs})


@app.route('/api/admin/competitions', methods=['POST'])
def save_competition():
    d = request.json
    conn = get_conn()
    cur = conn.cursor()
    comp_id = d.get('id')
    if comp_id:
        cur.execute(
            q("""UPDATE competitions SET title=?, image=?, description=?, start_date=?, end_date=?, attachment_url=?, status=?
                 WHERE id=?"""),
            (d['title'], d.get('image', ''), d['description'], d['startDate'], d['endDate'],
             d.get('attachmentUrl', ''), d['status'], comp_id)
        )
    else:
        comp_id = f"comp-{secrets.token_hex(4)}"
        cur.execute(
            q("""INSERT INTO competitions (id, title, image, description, start_date, end_date, attachment_url, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)"""),
            (comp_id, d['title'], d.get('image', ''), d['description'], d['startDate'], d['endDate'],
             d.get('attachmentUrl', ''), d['status'])
        )
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/competitions/<comp_id>', methods=['DELETE'])
def delete_competition(comp_id):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(q("DELETE FROM competitions WHERE id = ?"), (comp_id,))
    cur.execute(q("DELETE FROM winners WHERE competition_id = ?"), (comp_id,))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/winners', methods=['POST'])
def add_winner():
    d = request.json
    conn = get_conn()
    cur = conn.cursor()
    win_id = f"win-{secrets.token_hex(4)}"
    cur.execute(
        q("""INSERT INTO winners (id, competition_id, rank, full_name, grade, school, score, project_title)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)"""),
        (win_id, d['competitionId'], int(d['rank']), d['fullName'], d['grade'], d['school'],
         d.get('score', ''), d.get('projectTitle', ''))
    )
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/winners/<win_id>', methods=['DELETE'])
def delete_winner(win_id):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(q("DELETE FROM winners WHERE id = ?"), (win_id,))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/submissions/<sub_id>/reply', methods=['POST'])
def reply_submission(sub_id):
    d = request.json
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(q("SELECT replies_json FROM submissions WHERE id = ?"), (sub_id,))
    row = cur.fetchone()
    if not row:
        cur.close()
        conn.close()
        return jsonify({'error': 'یافت نشد'}), 404

    replies = json.loads(dict(row)['replies_json'] or '[]')
    now_str = datetime.now().strftime('%Y/%m/%d - %H:%M')
    if d.get('replyText'):
        replies.insert(0, {
            'adminName': d.get('adminName', 'مدیر'),
            'text': d['replyText'],
            'timestamp': now_str
        })

    cur.execute(
        q("UPDATE submissions SET status = ?, updated_at = ?, replies_json = ? WHERE id = ?"),
        (d['status'], now_str, json.dumps(replies, ensure_ascii=False), sub_id)
    )
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/announcements', methods=['POST'])
def add_announcement():
    d = request.json
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(q("INSERT INTO announcements (id, title, body, date) VALUES (?, ?, ?, ?)"),
                (f"ann-{secrets.token_hex(4)}", d['title'], d['body'], datetime.now().strftime('%Y/%m/%d')))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/announcements/<ann_id>', methods=['DELETE'])
def del_announcement(ann_id):
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(q("DELETE FROM announcements WHERE id = ?"), (ann_id,))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/change-password', methods=['POST'])
def change_password():
    d = request.json
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(q("SELECT * FROM admins WHERE id = ? AND password_hash = ?"),
                (d['adminId'], hash_password(d['oldPass'])))
    admin = cur.fetchone()
    if not admin:
        cur.close()
        conn.close()
        return jsonify({'error': 'رمز عبور فعلی اشتباه است'}), 400
    cur.execute(q("UPDATE admins SET password_hash = ? WHERE id = ?"),
                (hash_password(d['newPass']), d['adminId']))
    conn.commit()
    cur.close()
    conn.close()
    return jsonify({'ok': True})


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port)