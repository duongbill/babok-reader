"""Đóng gói sách (book.js + vi/*.js + fig/) thành 1 file .babok để nạp vào trình đọc trên thiết bị khác.
File gói chứa nội dung BABOK – chỉ dùng cá nhân, KHÔNG đăng lên mạng.
Usage: python -I tools/pack.py [out_path]   (mặc định: ../babok-pack.babok, ngoài thư mục repo)"""
import json, re, glob, base64, sys, os
B = json.loads(open('book.js', encoding='utf-8').read()[len('window.BOOK='):-1])
import subprocess
# đọc vi/*.js bằng Node để không phụ thuộc định dạng
vi = json.loads(subprocess.run(['node', '-e', "global.window={};const fs=require('fs');for(const f of fs.readdirSync('vi').sort())eval(fs.readFileSync('vi/'+f,'utf8'));process.stdout.write(JSON.stringify(window.VI_HUMAN))"], capture_output=True, check=True).stdout.decode('utf-8'))
figs = {}
for f in glob.glob('fig/*'):
    ext = f.rsplit('.', 1)[1]
    figs['fig/' + os.path.basename(f)] = f'data:image/{ "jpeg" if ext=="jpg" else ext};base64,' + base64.b64encode(open(f, 'rb').read()).decode()
out = sys.argv[1] if len(sys.argv) > 1 else '../babok-pack.babok'
json.dump({'v': 1, 'book': B, 'vi': vi, 'figs': figs}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(out, len(vi), 'ban dich,', len(figs), 'hinh,', round(os.path.getsize(out) / 1048576, 1), 'MB')
