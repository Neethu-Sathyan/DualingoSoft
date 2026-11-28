// C++ course. Same question format as python.js.
module.exports = {
  beginner: [
    {
      id: 'cpp-b1', title: 'Hello, C++!', topic: 'main, cout, includes',
      notesBefore: [
        { text: 'Every C++ program starts in `main()`. `#include <iostream>` gives you input/output.', code: '#include <iostream>\n\nint main() {\n    std::cout << "Hello, world!" << std::endl;\n    return 0;\n}' },
        { text: '`std::cout <<` prints. Statements end with a semicolon `;`. Braces `{ }` group code.' },
        { text: '`return 0;` from main means "the program finished successfully".' },
      ],
      questions: [
        { type: 'mc', prompt: 'Where does a C++ program start running?', options: ['start()', 'main()', 'The first line', 'init()'], answer: 1, explain: 'The entry point is always `main`.' },
        { type: 'fill', prompt: 'Fill in the header needed for std::cout.', code: '#include <________>', answer: ['iostream'], explain: '`<iostream>` declares cin and cout.' },
        { type: 'mc', prompt: 'What ends most C++ statements?', options: ['A newline', 'A colon :', 'A semicolon ;', 'A period .'], answer: 2, explain: 'Forgetting `;` is the most common beginner error.' },
        { type: 'fill', prompt: 'Complete the operator to print.', code: 'std::cout __ "Hi";', answer: ['<<'], explain: '`<<` is the stream insertion operator.' },
        { type: 'mc', prompt: 'What does this print?', code: 'std::cout << "A" << "B" << std::endl;', options: ['A B', 'AB', 'A\\nB', 'Error'], answer: 1, explain: 'Chained `<<` prints pieces back to back with no space.' },
      ],
      notesAfter: [
        { text: '`std::endl` prints a newline and flushes; `"\\n"` just prints a newline (faster).' },
        { text: '`using namespace std;` lets you write `cout` instead of `std::cout`, but avoid it in headers.' },
      ],
    },
    {
      id: 'cpp-b2', title: 'Variables & Types', topic: 'int, double, char, bool, string',
      notesBefore: [
        { text: 'C++ is statically typed: you declare the type when creating a variable.', code: 'int age = 20;\ndouble price = 9.99;\nchar grade = \'A\';\nbool ok = true;\nstd::string name = "Kai";   // needs <string>' },
        { text: 'Integer division truncates: `7 / 2` is `3`. Use a double to get `3.5`.', code: 'int a = 7 / 2;        // 3\ndouble b = 7 / 2.0;   // 3.5' },
        { text: '`auto` lets the compiler deduce the type: `auto x = 5;` makes an int.' },
      ],
      questions: [
        { type: 'mc', prompt: 'What is the value of `x`?', code: 'int x = 9 / 2;', options: ['4.5', '4', '5', 'Error'], answer: 1, explain: 'Integer division drops the fractional part.' },
        { type: 'mc', prompt: 'Which type stores a single character?', options: ['string', 'char', 'int', 'bool'], answer: 1, explain: '`char` holds one character in single quotes, like \'A\'.' },
        { type: 'fill', prompt: 'Declare a decimal number.', code: '______ pi = 3.14159;', answer: ['double', 'float', 'auto'], explain: '`double` is the usual floating-point type.' },
        { type: 'mc', prompt: 'What is `10 % 4`?', options: ['2', '2.5', '0', '4'], answer: 0, explain: '`%` is the remainder: 10 = 4*2 + 2.' },
        { type: 'mc', prompt: 'What type does `auto v = 2.5;` give `v`?', options: ['int', 'float', 'double', 'auto'], answer: 2, explain: 'A literal like 2.5 is a double.' },
      ],
      notesAfter: [
        { text: 'Always initialise variables. An uninitialised `int x;` holds garbage.' },
        { text: '`const int MAX = 10;` makes a value that cannot change.' },
      ],
    },
    {
      id: 'cpp-b3', title: 'Conditions & Loops', topic: 'if, for, while',
      notesBefore: [
        { text: 'Conditions go in parentheses, bodies in braces.', code: 'if (score >= 90) {\n    std::cout << "A";\n} else if (score >= 80) {\n    std::cout << "B";\n} else {\n    std::cout << "Keep going!";\n}' },
        { text: 'A `for` loop has init; condition; step.', code: 'for (int i = 0; i < 3; i++) {\n    std::cout << i;   // 012\n}' },
        { text: 'Logical operators: `&&` (and), `||` (or), `!` (not).' },
      ],
      questions: [
        { type: 'mc', prompt: 'What does this print?', code: 'for (int i = 1; i <= 3; i++)\n    std::cout << i;', options: ['012', '123', '1234', '0123'], answer: 1, explain: 'i goes 1, 2, 3.' },
        { type: 'fill', prompt: 'Fill in the logical AND operator.', code: 'if (age > 12 __ age < 20) { /* teen */ }', answer: ['&&'], explain: '`&&` is true only if both sides are true.' },
        { type: 'mc', prompt: 'How many times does the loop body run?', code: 'int n = 0;\nwhile (n < 5) {\n    n += 2;\n}', options: ['2', '3', '5', 'Forever'], answer: 1, explain: 'n goes 0 → 2 → 4 → 6; the body runs 3 times.' },
        { type: 'mc', prompt: 'What is printed?', code: 'int x = 5;\nif (x = 0) std::cout << "zero";\nelse std::cout << "other";', options: ['zero', 'other', 'Error', 'Nothing'], answer: 1, explain: '`x = 0` assigns 0 (false). Use `==` to compare!' },
        { type: 'mc', prompt: 'Which keyword exits a loop immediately?', options: ['exit', 'stop', 'break', 'return 0'], answer: 2, explain: '`break` leaves the nearest loop; `continue` skips to the next iteration.' },
      ],
      notesAfter: [
        { text: '`==` compares, `=` assigns. Mixing them up is a classic bug.' },
        { text: '`do { } while (cond);` always runs at least once.' },
      ],
    },
  ],
  intermediate: [
    {
      id: 'cpp-i1', title: 'Functions & References', topic: 'parameters, pass by value vs reference',
      notesBefore: [
        { text: 'Functions declare a return type and parameter types.', code: 'int square(int x) {\n    return x * x;\n}' },
        { text: 'By default arguments are copied (pass by value). Use `&` to pass by reference and modify the original.', code: 'void addOne(int& n) { n++; }\n\nint a = 5;\naddOne(a);   // a is now 6' },
        { text: '`const T&` avoids copying big objects while preventing changes.' },
      ],
      questions: [
        { type: 'mc', prompt: 'What is `a` afterwards?', code: 'void f(int n) { n = 100; }\nint a = 1;\nf(a);', options: ['1', '100', '0', 'Error'], answer: 0, explain: 'n is a copy, so a is unchanged.' },
        { type: 'mc', prompt: 'What is `a` afterwards?', code: 'void f(int& n) { n = 100; }\nint a = 1;\nf(a);', options: ['1', '100', '0', 'Error'], answer: 1, explain: 'n is a reference to a, so a changes.' },
        { type: 'fill', prompt: 'Return type for a function that returns nothing.', code: '____ greet() {\n    std::cout << "hi";\n}', answer: ['void'], explain: '`void` means no return value.' },
        { type: 'mc', prompt: 'Why use `const std::string& s` as a parameter?', options: ['To modify s', 'To avoid copying and prevent changes', 'It is required for strings', 'To make it global'], answer: 1, explain: 'A const reference is cheap and read-only.' },
        { type: 'mc', prompt: 'Two functions `int max(int,int)` and `double max(double,double)` is called:', options: ['Overriding', 'Overloading', 'Templating', 'An error'], answer: 1, explain: 'Same name, different parameter types = overloading.' },
      ],
      notesAfter: [
        { text: 'Pass small types (int, double) by value, big objects by `const&`.' },
        { text: 'Declare a function before use, or put a prototype like `int square(int);` at the top.' },
      ],
    },
    {
      id: 'cpp-i2', title: 'Vectors & Strings', topic: 'std::vector, std::string, range-for',
      notesBefore: [
        { text: '`std::vector` is a resizable array. Add with `push_back`, size with `.size()`.', code: '#include <vector>\nstd::vector<int> v = {1, 2, 3};\nv.push_back(4);\nv.size();   // 4' },
        { text: 'Range-based for loops iterate over every element.', code: 'for (int x : v) std::cout << x;\nfor (auto& x : v) x *= 2;   // modify in place' },
        { text: '`std::string` supports `+`, `.length()`, `.substr(pos, len)` and `[i]`.' },
      ],
      questions: [
        { type: 'fill', prompt: 'Add 7 to the end of the vector.', code: 'std::vector<int> v;\nv.__________(7);', answer: ['push_back', 'emplace_back'], explain: '`push_back` appends an element.' },
        { type: 'mc', prompt: 'What is printed?', code: 'std::vector<int> v = {4, 5, 6};\nstd::cout << v[1] + v.size();', options: ['8', '5', '7', '9'], answer: 0, explain: 'v[1] is 5 and size is 3: 5 + 3 = 8.' },
        { type: 'mc', prompt: 'What does `std::string("coding").substr(1, 3)` return?', options: ['"cod"', '"odi"', '"odin"', '"ding"'], answer: 1, explain: 'Start at index 1, take 3 chars: o, d, i.' },
        { type: 'mc', prompt: 'After `for (int x : v) x = 0;` what happens to v?', options: ['All zeros', 'Unchanged', 'Compile error', 'It is cleared'], answer: 1, explain: 'x is a copy. Use `int& x` to modify the elements.' },
        { type: 'mc', prompt: 'What does `v.at(10)` do on a 3-element vector?', options: ['Returns 0', 'Undefined behaviour', 'Throws std::out_of_range', 'Grows the vector'], answer: 2, explain: '`.at()` is bounds-checked; `v[10]` would be undefined behaviour.' },
      ],
      notesAfter: [
        { text: 'Prefer `std::vector` over raw arrays in modern C++.' },
        { text: '`#include <algorithm>` gives `std::sort(v.begin(), v.end())` and friends.' },
      ],
    },
    {
      id: 'cpp-i3', title: 'Classes', topic: 'class, constructors, access',
      notesBefore: [
        { text: 'A class bundles data and functions. Members are `private` by default in a class, `public` in a struct.', code: 'class Counter {\npublic:\n    Counter(int start) : count(start) {}\n    void inc() { count++; }\n    int get() const { return count; }\nprivate:\n    int count;\n};' },
        { text: 'The `: count(start)` part is a member initialiser list, the preferred way to set members.' },
        { text: 'A `const` member function promises not to modify the object.' },
      ],
      questions: [
        { type: 'mc', prompt: 'Default access for members of a `class`?', options: ['public', 'private', 'protected', 'static'], answer: 1, explain: '`class` defaults to private; `struct` defaults to public.' },
        { type: 'mc', prompt: 'What is printed?', code: 'Counter c(5);\nc.inc(); c.inc();\nstd::cout << c.get();', options: ['5', '6', '7', 'Error'], answer: 2, explain: 'Starts at 5, incremented twice.' },
        { type: 'fill', prompt: 'Which keyword makes the members below visible to everyone?', code: 'class Box {\n______:\n    int size;\n};', answer: ['public'], explain: '`public:` members are accessible from outside.' },
        { type: 'mc', prompt: 'A constructor has:', options: ['Return type void', 'The same name as the class and no return type', 'The name init', 'To be static'], answer: 1, explain: 'Constructors are named after the class and have no return type.' },
        { type: 'mc', prompt: 'What does `~Counter()` declare?', options: ['A copy constructor', 'A destructor', 'A negation operator', 'A private method'], answer: 1, explain: 'The destructor runs when the object is destroyed.' },
      ],
      notesAfter: [
        { text: 'Keep data private and expose behaviour through public methods (encapsulation).' },
        { text: 'Mark methods that don\'t change state as `const`.' },
      ],
    },
  ],
  advanced: [
    {
      id: 'cpp-a1', title: 'Pointers & Memory', topic: 'pointers, new/delete, smart pointers',
      notesBefore: [
        { text: 'A pointer stores an address. `&x` gets an address, `*p` reads the value it points to.', code: 'int x = 42;\nint* p = &x;\nstd::cout << *p;   // 42\n*p = 7;            // x is now 7' },
        { text: 'Manual `new` needs a matching `delete`. Modern C++ uses smart pointers instead.', code: '#include <memory>\nauto u = std::make_unique<int>(5);   // freed automatically\nauto s = std::make_shared<int>(9);   // reference counted' },
        { text: '`nullptr` is the null pointer. Dereferencing it is undefined behaviour.' },
      ],
      questions: [
        { type: 'mc', prompt: 'What is printed?', code: 'int a = 3;\nint* p = &a;\n*p += 2;\nstd::cout << a;', options: ['3', '5', 'An address', 'Error'], answer: 1, explain: 'p points at a, so changing *p changes a.' },
        { type: 'fill', prompt: 'Operator that gets the address of x.', code: 'int* p = _x;', answer: ['&'], explain: '`&` is the address-of operator.' },
        { type: 'mc', prompt: 'Which smart pointer has a single, non-copyable owner?', options: ['std::shared_ptr', 'std::unique_ptr', 'std::weak_ptr', 'std::auto_ptr'], answer: 1, explain: '`unique_ptr` can be moved but not copied.' },
        { type: 'mc', prompt: 'Memory from `new int[10]` should be freed with:', options: ['delete p;', 'delete[] p;', 'free(p);', 'Nothing'], answer: 1, explain: 'Arrays from `new[]` need `delete[]`.' },
        { type: 'mc', prompt: 'What does RAII mean in practice?', options: ['Resources are tied to object lifetime and freed in destructors', 'All memory is global', 'Use raw pointers everywhere', 'Garbage collection'], answer: 0, explain: 'Resource Acquisition Is Initialization: destructors release resources automatically.' },
      ],
      notesAfter: [
        { text: 'Prefer `std::make_unique` / `std::make_shared` over `new`.' },
        { text: 'References can\'t be null or reseated; pointers can. Use references when you can.' },
      ],
    },
    {
      id: 'cpp-a2', title: 'Templates', topic: 'function and class templates',
      notesBefore: [
        { text: 'Templates let you write code once for many types. The compiler generates a version per type.', code: 'template <typename T>\nT biggest(T a, T b) {\n    return a > b ? a : b;\n}\n\nbiggest(3, 9);       // int\nbiggest(2.5, 1.0);   // double' },
        { text: 'Class templates work the same way, which is how `std::vector<T>` is built.', code: 'template <typename T>\nstruct Box { T value; };\nBox<std::string> b{"hi"};' },
      ],
      questions: [
        { type: 'fill', prompt: 'Complete the template header.', code: 'template <________ T>\nT twice(T x) { return x * 2; }', answer: ['typename', 'class'], explain: '`typename` (or `class`) introduces a type parameter.' },
        { type: 'mc', prompt: 'What does `twice(2.5)` return with the template above?', options: ['5', '5.0 (a double)', 'Error', '2.5'], answer: 1, explain: 'T is deduced as double.' },
        { type: 'mc', prompt: 'When are templates instantiated?', options: ['At runtime', 'At compile time', 'At link time only', 'Never'], answer: 1, explain: 'The compiler generates code for each used type.' },
        { type: 'mc', prompt: 'What is `std::vector<int>`?', options: ['A function', 'A class template instantiated with int', 'A pointer', 'A macro'], answer: 1, explain: 'vector is a class template; `<int>` picks the element type.' },
        { type: 'mc', prompt: 'Why do templates usually live in header files?', options: ['Style only', 'The compiler needs the full definition where they are used', 'They run faster', 'Linkers forbid .cpp templates'], answer: 1, explain: 'Each translation unit that instantiates a template needs to see its body.' },
      ],
      notesAfter: [
        { text: 'C++20 concepts constrain templates: `template <std::integral T>`.' },
        { text: 'The STL (vector, map, sort...) is built almost entirely from templates.' },
      ],
    },
    {
      id: 'cpp-a3', title: 'Move Semantics & Lambdas', topic: 'std::move, rvalues, lambdas',
      notesBefore: [
        { text: 'Moving transfers resources instead of copying. `std::move` casts to an rvalue so a move constructor can steal the data.', code: 'std::vector<int> a(1000000, 1);\nstd::vector<int> b = std::move(a);   // cheap; a is now empty-ish' },
        { text: 'Lambdas are inline anonymous functions. The `[ ]` captures surrounding variables.', code: 'int k = 3;\nauto mul = [k](int x) { return x * k; };\nmul(5);   // 15\nstd::sort(v.begin(), v.end(), [](int a, int b) { return a > b; });' },
      ],
      questions: [
        { type: 'mc', prompt: 'What does `std::move(x)` actually do?', options: ['Copies x', 'Casts x to an rvalue reference so it can be moved from', 'Deletes x', 'Moves x to the heap'], answer: 1, explain: '`std::move` is just a cast; the move constructor does the work.' },
        { type: 'mc', prompt: 'What is printed?', code: 'int n = 2;\nauto f = [&n]() { n *= 10; };\nf();\nstd::cout << n;', options: ['2', '20', '10', 'Error'], answer: 1, explain: '`[&n]` captures by reference, so n is modified.' },
        { type: 'fill', prompt: 'Capture everything by value.', code: 'auto g = [_]() { return a + b; };', answer: ['='], explain: '`[=]` captures all used variables by copy; `[&]` by reference.' },
        { type: 'mc', prompt: 'What does `T&&` in `void f(std::string&& s)` bind to?', options: ['Only lvalues', 'Only rvalues (temporaries)', 'Pointers', 'Constants only'], answer: 1, explain: 'A non-template `&&` parameter is an rvalue reference.' },
        { type: 'mc', prompt: 'After `auto b = std::move(a);` for a std::string a, you should:', options: ['Keep using a\'s old value', 'Only assign to or destroy a', 'Call delete on a', 'Expect a compile error'], answer: 1, explain: 'A moved-from object is valid but unspecified; reassign before reading.' },
      ],
      notesAfter: [
        { text: 'Rule of zero: let members (vector, string, unique_ptr) manage resources so you need no custom copy/move.' },
        { text: 'Lambdas pair perfectly with STL algorithms like `std::sort`, `std::find_if`, `std::transform`.' },
      ],
    },
  ],
};
