"""Dựng tệp bộ bài chẩn đoán từ tệp soạn (python.py / javascript.py / cpp.py).

Mỗi bài có lời giải mẫu và đầu vào test; kết quả mong đợi được tính bằng cách chạy lời giải ở máy
(python / node / g++). Seed script sau đó chạy lại trên máy chấm EC2 để đối chiếu.
Chạy: python build.py python|javascript|cpp
"""
import importlib.util, json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "..", "src", "infrastructure", "data", "diagnosticBank"))
LANG = sys.argv[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, name + ".py"))
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    return mod.ITEMS


def run_stdio(lang, code, stdin, workdir):
    if lang == "python":
        cmd = [sys.executable, "-I", "-X", "utf8", "main.py"]
        open(os.path.join(workdir, "main.py"), "w", encoding="utf-8").write(code)
    elif lang == "javascript":
        cmd = ["node", "main.js"]
        open(os.path.join(workdir, "main.js"), "w", encoding="utf-8").write(code)
    else:
        cmd = [os.path.join(workdir, "main.exe")]
    for name in os.listdir(workdir):
        if name.endswith(".txt") or name.endswith(".csv"):
            os.remove(os.path.join(workdir, name))
    r = subprocess.run(cmd, input=stdin.encode("utf-8"), capture_output=True, cwd=workdir, timeout=20,
                       env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode("utf-8", "replace")[-800:])
    return r.stdout.decode("utf-8").replace("\r\n", "\n").rstrip()


def run_function(lang, code, entry, args, style):
    payload = json.dumps({"args": args, "style": style})
    if lang == "python":
        wrapper = code + "\nimport json as __j, sys as __s\n__p=__j.loads(__s.argv[1])\n" \
            f"__v={entry}(*__p['args']) if __p['style']=='spread' else {entry}(__p['args'][0])\n" \
            "print(__j.dumps(__v, ensure_ascii=False, allow_nan=False))\n"
        r = subprocess.run([sys.executable, "-I", "-X", "utf8", "-c", wrapper, payload], capture_output=True, timeout=20,
                           env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    else:
        wrapper = code + f"\nconst __p=JSON.parse(process.argv[1]);const __v=__p.style==='spread'?{entry}(...__p.args):{entry}(__p.args[0]);" \
            "process.stdout.write(JSON.stringify(__v));\n"
        r = subprocess.run(["node", "-e", wrapper, payload], capture_output=True, timeout=20)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode("utf-8", "replace")[-800:])
    return r.stdout.decode("utf-8").strip()


def main():
    items = load(LANG)
    seen, out = set(), []
    for item in items:
        key = item["id"]
        assert key not in seen, key; seen.add(key)
        assert item["difficulty"] in ("EASY", "MEDIUM", "HARD"), key
        assert key == f'{item["skill"]}-{item["difficulty"][0]}', key
        tests = item["tests"]
        assert 4 <= len(tests) <= 8, key
        mode = item.get("mode", "stdio")
        with tempfile.TemporaryDirectory() as wd:
            if LANG == "cpp":
                open(os.path.join(wd, "main.cpp"), "w", encoding="utf-8").write(item["solution"])
                c = subprocess.run(["g++", "-std=c++17", "-O2", "-o", os.path.join(wd, "main.exe"), os.path.join(wd, "main.cpp")],
                                   capture_output=True)
                if c.returncode != 0:
                    raise SystemExit(f"{key}: compile error\n{c.stderr.decode()[-1500:]}")
            built = []
            for i, t in enumerate(tests):
                try:
                    if mode == "function":
                        expected = run_function(LANG, item["solution"], item.get("entrypoint", "solution"), t["args"], t.get("style", "spread"))
                    else:
                        expected = run_stdio(LANG, item["solution"], t["in"], wd)
                except Exception as e:  # noqa
                    raise SystemExit(f"{key} test {i + 1}: {e}")
                if "out" in t and t["out"] != expected:
                    raise SystemExit(f"{key} test {i + 1}: hand-written expected {t['out']!r} != solution {expected!r}")
                if not expected.strip():
                    raise SystemExit(f"{key} test {i + 1}: empty output")
                case = {"expected": expected, "hidden": i >= 2, "boundary": bool(t.get("boundary"))}
                if mode == "function":
                    case["arguments"] = t["args"]; case["callStyle"] = t.get("style", "spread")
                else:
                    case["input"] = t["in"]
                built.append(case)
            if len({c["expected"] for c in built}) < 2:
                raise SystemExit(f"{key}: every test has the same expected output")
            if not any(c["boundary"] for c in built):
                raise SystemExit(f"{key}: no boundary test")
        entry = {k: item[k] for k in ("id", "skill", "difficulty", "title", "description", "inputFormat", "outputFormat",
                                       "starter", "solution", "pitfall", "hint") if k in item}
        entry.update(mode=mode, constraints=item.get("constraints", []), required=item.get("required", []),
                     forbidden=item.get("forbidden", []), tests=built)
        if mode == "function":
            entry["entrypoint"] = item.get("entrypoint", "solution")
        out.append(entry)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{LANG}.json")
    json.dump({"bankVersion": "diagnostic-bank-v1", "language": LANG.upper(), "items": out}, open(path, "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print(f"{LANG}: {len(out)} bài -> {path}")


main()
