"""Courses, levels and lessons. The lesson text lives in python.json and cpp.json.

Question types:
  mc   - multiple choice, `answer` is the option index
  fill - type the missing piece, `answer` is a list of accepted strings
"""
import json
from pathlib import Path

TRACKS = [
    {"id": "python", "name": "Python", "emoji": "🐍", "blurb": "Friendly syntax, huge ecosystem."},
    {"id": "cpp", "name": "C++", "emoji": "⚙️", "blurb": "Fast, powerful, close to the metal."},
]
LEVELS = [
    {"id": "beginner", "name": "Beginner", "emoji": "🌱", "blurb": "Never coded before? Start here."},
    {"id": "intermediate", "name": "Intermediate", "emoji": "🚀", "blurb": "You know the basics."},
    {"id": "advanced", "name": "Advanced", "emoji": "🧠", "blurb": "Ready for the deep end."},
]

_courses = {t["id"]: json.loads((Path(__file__).parent / f"{t['id']}.json").read_text("utf-8")) for t in TRACKS}
_by_id = {
    lesson["id"]: {**lesson, "track": track, "level": level}
    for track, levels in _courses.items() for level, lessons in levels.items() for lesson in lessons
}


def is_track(t) -> bool:
    return isinstance(t, str) and t in _courses


def is_level(l) -> bool:
    return any(l == x["id"] for x in LEVELS)


def lessons_for(track: str, level: str) -> list[dict]:
    return [_by_id[l["id"]] for l in _courses.get(track, {}).get(level, [])]


def get(lesson_id: str) -> dict | None:
    return _by_id.get(lesson_id)


def public_lesson(l: dict) -> dict:
    """Strip answers so the browser can't read them."""
    return {
        **{k: l[k] for k in ("id", "title", "topic", "track", "level", "notesBefore", "notesAfter")},
        "questions": [{k: q[k] for k in ("type", "prompt", "code", "options") if k in q} for q in l["questions"]],
    }


def _norm(s) -> str:
    return " ".join(str("" if s is None else s).split()).lower()


def is_correct(q: dict, answer) -> bool:
    if q["type"] == "mc":
        try:
            return not isinstance(answer, bool) and float(answer) == q["answer"]
        except (TypeError, ValueError):
            return False
    return _norm(answer) in {_norm(a) for a in q["answer"]}


def correct_text(q: dict) -> str:
    return q["options"][q["answer"]] if q["type"] == "mc" else q["answer"][0]
