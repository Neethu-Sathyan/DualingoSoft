// Python course. Question types:
//   mc   - multiple choice, `answer` is the option index
//   fill - type the missing piece, `answer` is a list of accepted strings
module.exports = {
  beginner: [
    {
      id: 'py-b1', title: 'Hello, Python!', topic: 'print() and variables',
      notesBefore: [
        { text: 'Python runs your code top to bottom. `print()` shows a value on the screen.', code: 'print("Hello, world!")' },
        { text: 'A variable is a name that points to a value. You create one with `=`. No type declaration needed.', code: 'name = "Ada"\nage = 36\nprint(name, age)' },
        { text: 'Variable names are case-sensitive: `Score` and `score` are different. Use snake_case by convention.' },
      ],
      questions: [
        { type: 'mc', prompt: 'What does this print?', code: 'print("Hi" + "!")', options: ['Hi!', 'Hi !', '"Hi"+"!"', 'Error'], answer: 0, explain: '`+` joins (concatenates) two strings with no space.' },
        { type: 'fill', prompt: 'Complete the code to show the text on screen.', code: '____("Ready to code")', answer: ['print'], explain: '`print()` writes values to the screen.' },
        { type: 'mc', prompt: 'Which line creates a variable named `count` holding 5?', options: ['count == 5', 'int count = 5', 'count = 5', '5 = count'], answer: 2, explain: 'A single `=` assigns. `==` compares.' },
        { type: 'mc', prompt: 'What is printed?', code: 'x = 3\nx = x + 2\nprint(x)', options: ['3', '5', 'x + 2', '32'], answer: 1, explain: 'x starts at 3, then becomes 3 + 2 = 5.' },
        { type: 'mc', prompt: 'Which is a valid Python variable name?', options: ['2nd_place', 'my-score', 'total_score', 'class'], answer: 2, explain: 'Names cannot start with a digit, contain `-`, or be keywords like `class`.' },
      ],
      notesAfter: [
        { text: '`print(a, b)` prints values separated by a space.' },
        { text: '`=` assigns a value, `==` checks equality.' },
        { text: 'Variables can be reassigned at any time, even to a different type.' },
      ],
    },
    {
      id: 'py-b2', title: 'Types & Math', topic: 'int, float, str, bool and operators',
      notesBefore: [
        { text: 'Core types: `int` (7), `float` (3.14), `str` ("hi") and `bool` (True / False). `type(x)` tells you which.', code: 'type(7)      # <class \'int\'>\ntype("7")    # <class \'str\'>' },
        { text: '`/` always gives a float. `//` is floor division, `%` is remainder, `**` is power.', code: '7 / 2   # 3.5\n7 // 2  # 3\n7 % 2   # 1\n2 ** 3  # 8' },
        { text: 'Convert between types with `int()`, `float()`, `str()`.', code: 'int("42") + 1   # 43' },
      ],
      questions: [
        { type: 'mc', prompt: 'What is `10 // 3`?', options: ['3.33', '3', '1', '4'], answer: 1, explain: '`//` divides and rounds down to a whole number.' },
        { type: 'mc', prompt: 'What is `10 % 3`?', options: ['1', '3', '0', '3.3'], answer: 0, explain: '`%` gives the remainder: 10 = 3*3 + 1.' },
        { type: 'fill', prompt: 'Fill in the operator so the result is 8.', code: 'print(2 __ 3)', answer: ['**'], explain: '`**` raises to a power: 2³ = 8.' },
        { type: 'mc', prompt: 'What does `type(4 / 2)` return?', options: ["<class 'int'>", "<class 'float'>", "<class 'str'>", 'Error'], answer: 1, explain: 'True division `/` always returns a float (2.0).' },
        { type: 'mc', prompt: 'What is printed?', code: 'print("5" + str(5))', options: ['10', '55', 'Error', '5 5'], answer: 1, explain: 'Both are strings, so `+` joins them: "55".' },
      ],
      notesAfter: [
        { text: '`/` → float, `//` → floor, `%` → remainder, `**` → power.' },
        { text: 'You cannot add a str and an int directly. Convert first with `str()` or `int()`.' },
        { text: '`True` and `False` are capitalised in Python.' },
      ],
    },
    {
      id: 'py-b3', title: 'Making Decisions', topic: 'if / elif / else',
      notesBefore: [
        { text: '`if` runs a block only when a condition is True. Blocks are defined by indentation (4 spaces), not braces.', code: 'temp = 30\nif temp > 25:\n    print("Hot!")\nelif temp > 15:\n    print("Nice")\nelse:\n    print("Cold")' },
        { text: 'Combine conditions with `and`, `or`, `not`. Compare with `==`, `!=`, `<`, `>`, `<=`, `>=`.' },
      ],
      questions: [
        { type: 'mc', prompt: 'What is printed?', code: 'x = 7\nif x > 5:\n    print("big")\nelse:\n    print("small")', options: ['big', 'small', 'big small', 'Nothing'], answer: 0, explain: '7 > 5 is True, so the first block runs.' },
        { type: 'fill', prompt: 'Fill in the keyword for "else if".', code: 'if a > b:\n    print("a")\n____ a == b:\n    print("same")', answer: ['elif'], explain: 'Python spells it `elif`.' },
        { type: 'mc', prompt: 'What does `not (3 > 2 and 1 > 5)` evaluate to?', options: ['True', 'False', 'Error', 'None'], answer: 0, explain: '3>2 is True, 1>5 is False, so `and` gives False; `not False` is True.' },
        { type: 'mc', prompt: 'What defines the body of an `if` in Python?', options: ['Curly braces { }', 'Indentation', 'The word `then`', 'Parentheses'], answer: 1, explain: 'Indentation is part of Python\'s syntax.' },
        { type: 'mc', prompt: 'What is printed?', code: 'n = 0\nif n:\n    print("yes")\nelse:\n    print("no")', options: ['yes', 'no', 'Error', '0'], answer: 1, explain: '0 is "falsy" in Python, so the else block runs.' },
      ],
      notesAfter: [
        { text: 'Don\'t forget the colon `:` at the end of `if`, `elif`, `else`.' },
        { text: 'Falsy values: `0`, `""`, `[]`, `{}`, `None`, `False`. Everything else is truthy.' },
      ],
    },
  ],
  intermediate: [
    {
      id: 'py-i1', title: 'Lists & Loops', topic: 'lists, for, range',
      notesBefore: [
        { text: 'A list holds an ordered collection. Indexes start at 0; negative indexes count from the end.', code: 'nums = [10, 20, 30]\nnums[0]    # 10\nnums[-1]   # 30\nnums.append(40)' },
        { text: '`for` loops over any iterable. `range(n)` gives 0..n-1.', code: 'for i in range(3):\n    print(i)   # 0 1 2' },
        { text: 'Slicing: `lst[start:stop]` takes items from start up to (not including) stop.', code: 'nums[1:3]  # [20, 30]' },
      ],
      questions: [
        { type: 'mc', prompt: 'What is `[5, 6, 7, 8][1:3]`?', options: ['[5, 6]', '[6, 7]', '[6, 7, 8]', '[5, 6, 7]'], answer: 1, explain: 'Index 1 up to but not including 3: 6 and 7.' },
        { type: 'mc', prompt: 'How many times does this print?', code: 'for i in range(2, 6):\n    print(i)', options: ['6', '5', '4', '3'], answer: 2, explain: 'range(2, 6) is 2, 3, 4, 5: four values.' },
        { type: 'fill', prompt: 'Add 99 to the end of the list.', code: 'items = [1, 2]\nitems.______(99)', answer: ['append'], explain: '`list.append(x)` adds x at the end.' },
        { type: 'mc', prompt: 'What is printed?', code: 'total = 0\nfor n in [1, 2, 3]:\n    total += n\nprint(total)', options: ['3', '6', '123', '0'], answer: 1, explain: '1 + 2 + 3 = 6.' },
        { type: 'mc', prompt: 'What does `len([[1, 2], [3]])` return?', options: ['3', '2', '1', 'Error'], answer: 1, explain: 'The outer list has two elements (both lists).' },
      ],
      notesAfter: [
        { text: 'Lists are mutable: you can change items in place with `lst[i] = x`.' },
        { text: '`enumerate(lst)` gives (index, value) pairs when you need both.' },
        { text: 'A `while` loop repeats as long as its condition is True.' },
      ],
    },
    {
      id: 'py-i2', title: 'Functions', topic: 'def, return, default arguments',
      notesBefore: [
        { text: 'Define reusable code with `def`. `return` sends a value back to the caller.', code: 'def area(w, h):\n    return w * h\n\narea(3, 4)   # 12' },
        { text: 'Parameters can have defaults, and you can call with keyword arguments.', code: 'def greet(name, greeting="Hi"):\n    return f"{greeting}, {name}!"\n\ngreet("Sam")                 # Hi, Sam!\ngreet("Sam", greeting="Yo")  # Yo, Sam!' },
        { text: 'A function with no `return` returns `None`.' },
      ],
      questions: [
        { type: 'fill', prompt: 'Which keyword defines a function?', code: '___ double(x):\n    return x * 2', answer: ['def'], explain: '`def name(params):` starts a function definition.' },
        { type: 'mc', prompt: 'What is printed?', code: 'def f(a, b=10):\n    return a + b\nprint(f(5))', options: ['5', '15', '10', 'Error'], answer: 1, explain: 'b defaults to 10, so 5 + 10 = 15.' },
        { type: 'mc', prompt: 'What does this print?', code: 'def hello():\n    print("hey")\nx = hello()\nprint(x)', options: ['hey then hey', 'hey then None', 'None', 'Error'], answer: 1, explain: 'hello() prints "hey" and returns None, which is then printed.' },
        { type: 'mc', prompt: 'What is the output?', code: 'name = "Lin"\nprint(f"Hi {name}!")', options: ['Hi {name}!', 'Hi Lin!', 'f"Hi Lin!"', 'Error'], answer: 1, explain: 'f-strings substitute expressions in `{}`.' },
        { type: 'mc', prompt: 'What is printed?', code: 'def add(*nums):\n    return sum(nums)\nprint(add(1, 2, 3))', options: ['(1, 2, 3)', '6', '123', 'Error'], answer: 1, explain: '`*nums` collects all positional args into a tuple; sum is 6.' },
      ],
      notesAfter: [
        { text: 'Keep functions small and focused: one job each.' },
        { text: '`*args` collects extra positional args, `**kwargs` collects extra keyword args.' },
        { text: 'Never use a mutable default like `def f(x=[])`; use `None` and create the list inside.' },
      ],
    },
    {
      id: 'py-i3', title: 'Dictionaries', topic: 'dict, keys, values, comprehensions',
      notesBefore: [
        { text: 'A dict maps keys to values. Look up by key, add by assigning.', code: 'ages = {"ana": 30, "bo": 25}\nages["ana"]      # 30\nages["cy"] = 41' },
        { text: '`.get(key, default)` avoids a KeyError when a key is missing.', code: 'ages.get("zed", 0)   # 0' },
        { text: 'Loop over pairs with `.items()`. Comprehensions build lists/dicts in one line.', code: 'squares = [n * n for n in range(4)]   # [0, 1, 4, 9]\n{k: v + 1 for k, v in ages.items()}' },
      ],
      questions: [
        { type: 'mc', prompt: 'What does `{"a": 1}.get("b", 5)` return?', options: ['None', '1', '5', 'KeyError'], answer: 2, explain: 'Key "b" is missing, so the default 5 is returned.' },
        { type: 'mc', prompt: 'What is `[x * 2 for x in [1, 2, 3] if x > 1]`?', options: ['[2, 4, 6]', '[4, 6]', '[2, 3]', '[1, 2, 3]'], answer: 1, explain: 'Keeps 2 and 3, then doubles them.' },
        { type: 'fill', prompt: 'Loop over key/value pairs.', code: 'for k, v in prices._____():\n    print(k, v)', answer: ['items'], explain: '`.items()` yields (key, value) tuples.' },
        { type: 'mc', prompt: 'What is printed?', code: 'd = {"x": 1}\nd["x"] += 1\nprint(d)', options: ["{'x': 1}", "{'x': 2}", "{'x': 11}", 'Error'], answer: 1, explain: 'The value at key "x" goes from 1 to 2.' },
        { type: 'mc', prompt: 'Which can NOT be used as a dict key?', options: ['"name"', '42', '(1, 2)', '[1, 2]'], answer: 3, explain: 'Keys must be hashable; lists are mutable and unhashable.' },
      ],
      notesAfter: [
        { text: 'Dict lookups are fast: on average O(1).' },
        { text: 'Since Python 3.7 dicts keep insertion order.' },
        { text: 'Use `in` to test for a key: `if "ana" in ages:`.' },
      ],
    },
  ],
  advanced: [
    {
      id: 'py-a1', title: 'Classes & Objects', topic: 'class, __init__, methods, inheritance',
      notesBefore: [
        { text: 'A class is a blueprint. `__init__` sets up a new object; `self` is the object itself.', code: 'class Dog:\n    def __init__(self, name):\n        self.name = name\n    def speak(self):\n        return f"{self.name} says woof"\n\nDog("Rex").speak()' },
        { text: 'Inheritance: a subclass gets the parent\'s methods and can override them. `super()` calls the parent.', code: 'class Puppy(Dog):\n    def speak(self):\n        return super().speak() + "!"' },
      ],
      questions: [
        { type: 'fill', prompt: 'Name the method that initialises a new object.', code: 'class Point:\n    def ________(self, x, y):\n        self.x = x', answer: ['__init__'], explain: '`__init__` runs when you create an instance.' },
        { type: 'mc', prompt: 'What is printed?', code: 'class A:\n    def hi(self): return "A"\nclass B(A):\n    def hi(self): return "B" + super().hi()\nprint(B().hi())', options: ['A', 'B', 'BA', 'AB'], answer: 2, explain: 'B.hi returns "B" + A.hi() = "BA".' },
        { type: 'mc', prompt: 'What is `self` in a method?', options: ['A keyword for the class', 'The instance the method was called on', 'A global variable', 'The parent class'], answer: 1, explain: '`self` is the specific object, passed automatically.' },
        { type: 'mc', prompt: 'Which dunder method controls what `print(obj)` shows?', options: ['__init__', '__str__', '__len__', '__call__'], answer: 1, explain: '`__str__` returns the human-readable string.' },
        { type: 'mc', prompt: 'What is printed?', code: 'class C:\n    count = 0\n    def __init__(self):\n        C.count += 1\nC(); C()\nprint(C.count)', options: ['0', '1', '2', 'Error'], answer: 2, explain: '`count` is a class attribute shared by all instances; it was incremented twice.' },
      ],
      notesAfter: [
        { text: 'Instance attributes live on `self`; class attributes are shared.' },
        { text: '`@property` turns a method into a read-only attribute.' },
        { text: '`@dataclass` auto-generates `__init__`, `__repr__` and `__eq__` for data classes.' },
      ],
    },
    {
      id: 'py-a2', title: 'Generators & Iterators', topic: 'yield, lazy evaluation',
      notesBefore: [
        { text: 'A function with `yield` is a generator: it produces values one at a time, pausing in between.', code: 'def countdown(n):\n    while n > 0:\n        yield n\n        n -= 1\n\nlist(countdown(3))   # [3, 2, 1]' },
        { text: 'Generator expressions use `()` and are lazy: nothing is computed until you iterate.', code: 'total = sum(x * x for x in range(1_000_000))' },
        { text: '`next(gen)` pulls the next value; when exhausted it raises `StopIteration`.' },
      ],
      questions: [
        { type: 'fill', prompt: 'Which keyword makes this function a generator?', code: 'def evens():\n    for i in range(0, 10, 2):\n        _____ i', answer: ['yield'], explain: '`yield` hands out a value and pauses the function.' },
        { type: 'mc', prompt: 'What is printed?', code: 'g = (n * 10 for n in [1, 2, 3])\nprint(next(g), next(g))', options: ['10 10', '10 20', '1 2', 'Error'], answer: 1, explain: 'Each `next` resumes the generator: 10, then 20.' },
        { type: 'mc', prompt: 'Why use a generator for a huge range?', options: ['It is always faster', 'It uses almost no memory', 'It sorts values', 'It runs in parallel'], answer: 1, explain: 'Values are produced one at a time instead of building a full list.' },
        { type: 'mc', prompt: 'What is printed?', code: 'g = (x for x in [1, 2])\nlist(g)\nprint(list(g))', options: ['[1, 2]', '[]', '[1, 2, 1, 2]', 'Error'], answer: 1, explain: 'A generator can be consumed only once; the second list is empty.' },
        { type: 'mc', prompt: 'What does `yield from other()` do?', options: ['Returns other()', 'Yields every value from another iterable', 'Stops the generator', 'Imports a module'], answer: 1, explain: '`yield from` delegates to a sub-iterable.' },
      ],
      notesAfter: [
        { text: 'Generators are single-use and lazy.' },
        { text: '`itertools` has powerful lazy tools: `islice`, `chain`, `groupby`, `count`.' },
      ],
    },
    {
      id: 'py-a3', title: 'Decorators & Context Managers', topic: '@decorator, with',
      notesBefore: [
        { text: 'A decorator wraps a function to add behaviour. `@timer` above `def f` means `f = timer(f)`.', code: 'def shout(fn):\n    def wrapper(*a, **k):\n        return fn(*a, **k).upper()\n    return wrapper\n\n@shout\ndef hi(): return "hi"\n\nhi()   # "HI"' },
        { text: '`with` guarantees setup and cleanup, e.g. files are closed even if an error occurs.', code: 'with open("notes.txt") as f:\n    data = f.read()\n# f is closed here' },
      ],
      questions: [
        { type: 'mc', prompt: '`@deco` above `def f(): ...` is equivalent to:', options: ['deco = f(deco)', 'f = deco(f)', 'f = deco', 'deco(f())'], answer: 1, explain: 'The decorator receives the function and its return value replaces it.' },
        { type: 'mc', prompt: 'What is printed?', code: 'def twice(fn):\n    def w():\n        fn(); fn()\n    return w\n@twice\ndef ping(): print("ping")\nping()', options: ['ping', 'ping ping (two lines)', 'Nothing', 'Error'], answer: 1, explain: 'The wrapper calls the original twice.' },
        { type: 'fill', prompt: 'Which keyword opens a context manager?', code: '____ open("a.txt") as f:\n    print(f.read())', answer: ['with'], explain: '`with` calls `__enter__` and guarantees `__exit__`.' },
        { type: 'mc', prompt: 'Which two methods make a class a context manager?', options: ['__open__ / __close__', '__enter__ / __exit__', '__start__ / __stop__', '__iter__ / __next__'], answer: 1, explain: '`with` calls `__enter__` at start and `__exit__` at the end.' },
        { type: 'mc', prompt: 'Why use `functools.wraps` in a decorator?', options: ['To make it faster', "To keep the original function's name and docstring", 'To allow arguments', 'It is required syntax'], answer: 1, explain: '`@wraps(fn)` copies metadata like `__name__` to the wrapper.' },
      ],
      notesAfter: [
        { text: 'Decorators are great for logging, timing, caching (`@functools.lru_cache`) and auth checks.' },
        { text: '`contextlib.contextmanager` lets you write a context manager with a generator and one `yield`.' },
      ],
    },
  ],
};
