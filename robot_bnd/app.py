import os
import json
import sqlite3
import hashlib
import secrets
from datetime import datetime
from flask import Flask, request, jsonify, send_from_directory
from werkzeug.utils import secure_filename

app = Flask(__name__, static_folder='static', static_url_path='')
app.config['MAX_CONTENT_LENGTH'] = 300 * 1024 * 1024  # حداکثر 300 مگابایت

DB_PATH = 'database.db'
UPLOAD_FOLDER = 'uploads'
os.makedirs(UPLOAD_FOLDER, exist_ok=True)


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode('utf-8')).hexdigest()


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cur = conn.cursor()

    cur.executescript('''
    CREATE TABLE IF NOT EXISTS admins (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS competitions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        image TEXT,
        description TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        attachment_url TEXT,
        status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS winners (
        id TEXT PRIMARY KEY,
        competition_id TEXT NOT NULL,
        rank INTEGER NOT NULL,
        full_name TEXT NOT NULL,
        grade TEXT NOT NULL,
        school TEXT NOT NULL,
        score TEXT,
        project_title TEXT
    );

    CREATE TABLE IF NOT EXISTS submissions (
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
    );

    CREATE TABLE IF NOT EXISTS announcements (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gallery (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        url TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        user_label TEXT NOT NULL,
        time TEXT NOT NULL
    );
    ''')

    # ایجاد مدیر پیش‌فرض با نام کاربری admin و رمز 139224
    cur.execute("SELECT COUNT(*) FROM admins")
    if cur.fetchone()[0] == 0:
        cur.execute(
            "INSERT INTO admins (id, name, username, password_hash, role) VALUES (?, ?, ?, ?, ?)",
            ('adm-1', 'مدیر ارشد انجمن', 'admin', hash_password('139224'), 'super_admin')
        )

    # داده‌های اولیه نمونه در صورت خالی بودن
    cur.execute("SELECT COUNT(*) FROM competitions")
    if cur.fetchone()[0] == 0:
        cur.execute(
            """INSERT INTO competitions (id, title, image, description, start_date, end_date, attachment_url, status)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                'comp-101',
                'لیگ طراحی ربات مسیریاب هوشمند (Line Follower)',
                'https://images.unsplash.com/photo-1561557944-6e7860d1a7eb?auto=format&fit=crop&w=900&q=80',
                'طراحی الگوریتم کنترل PID و نقشه شماتیک ربات مسیریاب هوشمند ویژه دانش‌آموزان انرژی اتمی بندرعباس.',
                '۱۴۰۵/۰۹/۰۵',
                '۱۴۰۵/۱۰/۱۵',
                '',
                'active'
            )
        )

    conn.commit()
    conn.close()


init_db()


@app.route('/')
def index():
    return send_from_directory('static', 'index.html')


# دریافت کل اطلاعات عمومی سایت
@app.route('/api/public-data', methods=['GET'])
def get_public_data():
    conn = get_db()
    comps = [dict(r) for r in conn.execute("SELECT * FROM competitions ORDER BY rowid DESC").fetchall()]
    winners = [dict(r) for r in conn.execute("SELECT * FROM winners ORDER BY rank ASC").fetchall()]
    anns = [dict(r) for r in conn.execute("SELECT * FROM announcements ORDER BY rowid DESC").fetchall()]
    gal = [dict(r) for r in conn.execute("SELECT * FROM gallery ORDER BY rowid DESC").fetchall()]
    sub_count = conn.execute("SELECT COUNT(*) FROM submissions").fetchone()[0]
    conn.close()

    return jsonify({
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
        'gallery': gal,
        'submissionsCount': sub_count
    })


# ثبت پاسخ دانش‌آموز + آپلود فایل تا 300 مگابایت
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

    conn = get_db()
    conn.execute(
        """INSERT INTO submissions
           (id, tracking_code, competition_id, first_name, last_name, student_class, school_name, notes,
            file_name, saved_file_name, file_size, status, created_at, updated_at, replies_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (sub_id, tracking_code, competition_id, first_name, last_name, student_class, school_name,
         notes, file_name, saved_file_name, file_size, 'جدید', now_str, now_str, '[]')
    )
    conn.execute(
        "INSERT INTO audit_logs (action, user_label, time) VALUES (?, ?, ?)",
        (f"ثبت پاسخ جدید توسط {first_name} {last_name} ({tracking_code})", "دانش‌آموز", now_str)
    )
    conn.commit()
    conn.close()

    return jsonify({'trackingCode': tracking_code})


# پیگیری پاسخ با کد اختصاصی
@app.route('/api/track/<code>', methods=['GET'])
def track_submission(code):
    conn = get_db()
    row = conn.execute("SELECT * FROM submissions WHERE UPPER(tracking_code) = ?", (code.upper(),)).fetchone()
    if not row:
        conn.close()
        return jsonify({'found': False}), 404

    comp = conn.execute("SELECT title FROM competitions WHERE id = ?", (row['competition_id'],)).fetchone()
    conn.close()

    return jsonify({
        'found': True,
        'competitionTitle': comp['title'] if comp else 'نامشخص',
        'firstName': row['first_name'],
        'lastName': row['last_name'],
        'studentClass': row['student_class'],
        'status': row['status'],
        'updatedAt': row['updated_at'],
        'replies': json.loads(row['replies_json'] or '[]')
    })


# دانلود فایل ضمیمه توسط مدیر
@app.route('/uploads/<path:filename>')
def download_upload(filename):
    return send_from_directory(UPLOAD_FOLDER, filename, as_attachment=True)


# ورود مدیر
@app.route('/api/admin/login', methods=['POST'])
def admin_login():
    data = request.json or {}
    username = data.get('username', '').strip()
    password = data.get('password', '')
    conn = get_db()
    admin = conn.execute(
        "SELECT id, name, username, role FROM admins WHERE username = ? AND password_hash = ?",
        (username, hash_password(password))
    ).fetchone()
    if not admin:
        conn.close()
        return jsonify({'error': 'نام کاربری یا رمز عبور اشتباه است'}), 401

    now_str = datetime.now().strftime('%Y/%m/%d - %H:%M')
    conn.execute("INSERT INTO audit_logs (action, user_label, time) VALUES (?, ?, ?)",
                 ("ورود موفق به پنل مدیریت", admin['name'], now_str))
    conn.commit()
    conn.close()
    return jsonify(dict(admin))


# دریافت کل اطلاعات پنل مدیریت
@app.route('/api/admin/all', methods=['GET'])
def admin_get_all():
    conn = get_db()
    subs = [dict(r) for r in conn.execute("SELECT * FROM submissions ORDER BY rowid DESC").fetchall()]
    logs = [dict(r) for r in conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 50").fetchall()]
    admins = [dict(r) for r in conn.execute("SELECT id, name, username, role FROM admins").fetchall()]
    conn.close()

    formatted_subs = [{
        'id': s['id'], 'trackingCode': s['tracking_code'], 'competitionId': s['competition_id'],
        'firstName': s['first_name'], 'lastName': s['last_name'], 'studentClass': s['student_class'],
        'schoolName': s['school_name'], 'notes': s['notes'], 'fileName': s['file_name'],
        'savedFileName': s['saved_file_name'], 'fileSize': s['file_size'], 'status': s['status'],
        'createdAt': s['created_at'], 'updatedAt': s['updated_at'],
        'replies': json.loads(s['replies_json'] or '[]')
    } for s in subs]

    return jsonify({'submissions': formatted_subs, 'auditLogs': logs, 'admins': admins})


# مدیریت مسابقات (ایجاد / ویرایش / حذف)
@app.route('/api/admin/competitions', methods=['POST'])
def save_competition():
    d = request.json
    conn = get_db()
    comp_id = d.get('id') or f"comp-{secrets.token_hex(4)}"
    conn.execute(
        """INSERT OR REPLACE INTO competitions
           (id, title, image, description, start_date, end_date, attachment_url, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (comp_id, d['title'], d.get('image', ''), d['description'], d['startDate'], d['endDate'],
         d.get('attachmentUrl', ''), d['status'])
    )
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/competitions/<comp_id>', methods=['DELETE'])
def delete_competition(comp_id):
    conn = get_db()
    conn.execute("DELETE FROM competitions WHERE id = ?", (comp_id,))
    conn.execute("DELETE FROM winners WHERE competition_id = ?", (comp_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


# مدیریت افراد برتر (افزودن / حذف)
@app.route('/api/admin/winners', methods=['POST'])
def add_winner():
    d = request.json
    conn = get_db()
    win_id = f"win-{secrets.token_hex(4)}"
    conn.execute(
        """INSERT INTO winners (id, competition_id, rank, full_name, grade, school, score, project_title)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (win_id, d['competitionId'], int(d['rank']), d['fullName'], d['grade'], d['school'],
         d.get('score', ''), d.get('projectTitle', ''))
    )
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/winners/<win_id>', methods=['DELETE'])
def delete_winner(win_id):
    conn = get_db()
    conn.execute("DELETE FROM winners WHERE id = ?", (win_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


# پاسخ مدیر به دانش‌آموز و تغییر وضعیت
@app.route('/api/admin/submissions/<sub_id>/reply', methods=['POST'])
def reply_submission(sub_id):
    d = request.json
    conn = get_db()
    row = conn.execute("SELECT replies_json FROM submissions WHERE id = ?", (sub_id,)).fetchone()
    if not row:
        conn.close()
        return jsonify({'error': 'یافت نشد'}), 404

    replies = json.loads(row['replies_json'] or '[]')
    now_str = datetime.now().strftime('%Y/%m/%d - %H:%M')
    if d.get('replyText'):
        replies.insert(0, {
            'adminName': d.get('adminName', 'مدیر'),
            'text': d['replyText'],
            'timestamp': now_str
        })

    conn.execute(
        "UPDATE submissions SET status = ?, updated_at = ?, replies_json = ? WHERE id = ?",
        (d['status'], now_str, json.dumps(replies, ensure_ascii=False), sub_id)
    )
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


# اطلاعیه‌ها، گالری و تغییر رمز عبور
@app.route('/api/admin/announcements', methods=['POST'])
def add_announcement():
    d = request.json
    conn = get_db()
    conn.execute("INSERT INTO announcements (id, title, body, date) VALUES (?, ?, ?, ?)",
                 (f"ann-{secrets.token_hex(4)}", d['title'], d['body'], datetime.now().strftime('%Y/%m/%d')))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/announcements/<ann_id>', methods=['DELETE'])
def del_announcement(ann_id):
    conn = get_db()
    conn.execute("DELETE FROM announcements WHERE id = ?", (ann_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/gallery', methods=['POST'])
def add_gallery():
    d = request.json
    conn = get_db()
    conn.execute("INSERT INTO gallery (id, title, url) VALUES (?, ?, ?)",
                 (f"gal-{secrets.token_hex(4)}", d['title'], d['url']))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/gallery/<gal_id>', methods=['DELETE'])
def del_gallery(gal_id):
    conn = get_db()
    conn.execute("DELETE FROM gallery WHERE id = ?", (gal_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/admin/change-password', methods=['POST'])
def change_password():
    d = request.json
    conn = get_db()
    admin = conn.execute("SELECT * FROM admins WHERE id = ? AND password_hash = ?",
                         (d['adminId'], hash_password(d['oldPass']))).fetchone()
    if not admin:
        conn.close()
        return jsonify({'error': 'رمز عبور فعلی اشتباه است'}), 400
    conn.execute("UPDATE admins SET password_hash = ? WHERE id = ?",
                 (hash_password(d['newPass']), d['adminId']))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port)