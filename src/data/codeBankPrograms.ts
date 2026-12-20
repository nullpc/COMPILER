export interface CodeBankProgram {
  id: string;
  language: 'c' | 'cpp';
  title: string;
  filename: string;
  description: string;
  sampleInput?: string;
  code: string;
}

export const CODE_BANK_C: CodeBankProgram[] = [
  {
    id: 'cb-c-01',
    language: 'c',
    title: 'Area & Perimeter of Rectangle',
    filename: 'RECT_AREA.C',
    description: 'Reads length and breadth and calculates area and perimeter.',
    sampleInput: '10 5',
    code: `#include <stdio.h>

int main() {
    float length, breadth, area, perimeter;
    printf("Enter length and breadth: ");
    scanf("%f %f", &length, &breadth);

    area = length * breadth;
    perimeter = 2 * (length + breadth);

    printf("Area = %.2f\\n", area);
    printf("Perimeter = %.2f\\n", perimeter);
    return 0;
}
`,
  },
  {
    id: 'cb-c-02',
    language: 'c',
    title: 'Sum of Two Numbers',
    filename: 'SUM_TWO.C',
    description: 'Takes two integers from the user and prints their sum.',
    sampleInput: '15 27',
    code: `#include <stdio.h>

int main() {
    int a, b, sum;
    printf("Enter two numbers: ");
    scanf("%d %d", &a, &b);

    sum = a + b;
    printf("Sum = %d\\n", sum);
    return 0;
}
`,
  },
  {
    id: 'cb-c-03',
    language: 'c',
    title: 'Check Even or Odd',
    filename: 'EVEN_ODD.C',
    description: 'Checks whether an integer is divisible by 2 using modulus.',
    sampleInput: '14',
    code: `#include <stdio.h>

int main() {
    int n;
    printf("Enter a number: ");
    scanf("%d", &n);

    if (n % 2 == 0) {
        printf("%d is Even\\n", n);
    } else {
        printf("%d is Odd\\n", n);
    }
    return 0;
}
`,
  },
  {
    id: 'cb-c-04',
    language: 'c',
    title: 'Area & Circumference of Circle',
    filename: 'CIRCLE_AREA.C',
    description: 'Computes circle area and circumference from its radius.',
    sampleInput: '7',
    code: `#include <stdio.h>

int main() {
    float r, area, circumference;
    const float PI = 3.14159f;

    printf("Enter radius: ");
    scanf("%f", &r);

    area = PI * r * r;
    circumference = 2 * PI * r;

    printf("Area = %.2f\\n", area);
    printf("Circumference = %.2f\\n", circumference);
    return 0;
}
`,
  },
  {
    id: 'cb-c-05',
    language: 'c',
    title: 'Simple Interest Calculator',
    filename: 'SIMPLE_INT.C',
    description: 'Calculates simple interest using principal, rate, and time.',
    sampleInput: '1000 5 2',
    code: `#include <stdio.h>

int main() {
    float p, r, t, si;
    printf("Enter principal, rate, and time: ");
    scanf("%f %f %f", &p, &r, &t);

    si = (p * r * t) / 100.0f;
    printf("Simple Interest = %.2f\\n", si);
    printf("Total Amount = %.2f\\n", p + si);
    return 0;
}
`,
  },
  {
    id: 'cb-c-06',
    language: 'c',
    title: 'Celsius to Fahrenheit',
    filename: 'TEMP_CONV.C',
    description: 'Converts temperature from Celsius to Fahrenheit scale.',
    sampleInput: '37',
    code: `#include <stdio.h>

int main() {
    float celsius, fahrenheit;
    printf("Enter temperature in Celsius: ");
    scanf("%f", &celsius);

    fahrenheit = (celsius * 9.0f / 5.0f) + 32.0f;
    printf("%.2f C = %.2f F\\n", celsius, fahrenheit);
    return 0;
}
`,
  },
  {
    id: 'cb-c-07',
    language: 'c',
    title: 'Swap Two Numbers',
    filename: 'SWAP_NUM.C',
    description: 'Swaps values of two integers using a temporary variable.',
    sampleInput: '12 25',
    code: `#include <stdio.h>

int main() {
    int a, b, temp;
    printf("Enter two numbers: ");
    scanf("%d %d", &a, &b);

    printf("Before Swap: a = %d, b = %d\\n", a, b);
    temp = a;
    a = b;
    b = temp;
    printf("After Swap:  a = %d, b = %d\\n", a, b);
    return 0;
}
`,
  },
  {
    id: 'cb-c-08',
    language: 'c',
    title: 'Largest of Three Numbers',
    filename: 'LARGEST_3.C',
    description: 'Finds the maximum among three input integers.',
    sampleInput: '42 87 19',
    code: `#include <stdio.h>

int main() {
    int a, b, c;
    printf("Enter three numbers: ");
    scanf("%d %d %d", &a, &b, &c);

    if (a >= b && a >= c) {
        printf("Largest = %d\\n", a);
    } else if (b >= a && b >= c) {
        printf("Largest = %d\\n", b);
    } else {
        printf("Largest = %d\\n", c);
    }
    return 0;
}
`,
  },
  {
    id: 'cb-c-09',
    language: 'c',
    title: 'Check Leap Year',
    filename: 'LEAP_YEAR.C',
    description: 'Determines whether a given year is a leap year.',
    sampleInput: '2024',
    code: `#include <stdio.h>

int main() {
    int year;
    printf("Enter a year: ");
    scanf("%d", &year);

    if ((year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)) {
        printf("%d is a Leap Year\\n", year);
    } else {
        printf("%d is not a Leap Year\\n", year);
    }
    return 0;
}
`,
  },
  {
    id: 'cb-c-10',
    language: 'c',
    title: 'Multiplication Table',
    filename: 'MULT_TABLE.C',
    description: 'Prints the multiplication table of a number from 1 to 10.',
    sampleInput: '5',
    code: `#include <stdio.h>

int main() {
    int n, i;
    printf("Enter a number: ");
    scanf("%d", &n);

    for (i = 1; i <= 10; i++) {
        printf("%d x %d = %d\\n", n, i, n * i);
    }
    return 0;
}
`,
  },
  {
    id: 'cb-c-11',
    language: 'c',
    title: 'Factorial of a Number',
    filename: 'FACTORIAL.C',
    description: 'Computes the factorial (n!) using a simple for loop.',
    sampleInput: '5',
    code: `#include <stdio.h>

int main() {
    int n, i;
    long fact = 1;
    printf("Enter a positive integer: ");
    scanf("%d", &n);

    for (i = 1; i <= n; i++) {
        fact = fact * i;
    }
    printf("Factorial of %d = %ld\\n", n, fact);
    return 0;
}
`,
  },
  {
    id: 'cb-c-12',
    language: 'c',
    title: 'Fibonacci Series',
    filename: 'FIBONACCI.C',
    description: 'Generates the first N terms of the Fibonacci sequence.',
    sampleInput: '7',
    code: `#include <stdio.h>

int main() {
    int n, i, a = 0, b = 1, next;
    printf("Enter number of terms: ");
    scanf("%d", &n);

    printf("Fibonacci Series: ");
    for (i = 1; i <= n; i++) {
        printf("%d ", a);
        next = a + b;
        a = b;
        b = next;
    }
    printf("\\n");
    return 0;
}
`,
  },
  {
    id: 'cb-c-13',
    language: 'c',
    title: 'Sum of Digits',
    filename: 'SUM_DIGITS.C',
    description: 'Adds together all digits of an entered integer.',
    sampleInput: '1234',
    code: `#include <stdio.h>

int main() {
    int n, sum = 0, rem;
    printf("Enter a number: ");
    scanf("%d", &n);

    while (n > 0) {
        rem = n % 10;
        sum = sum + rem;
        n = n / 10;
    }
    printf("Sum of digits = %d\\n", sum);
    return 0;
}
`,
  },
  {
    id: 'cb-c-14',
    language: 'c',
    title: 'Reverse a Number',
    filename: 'REVERSE_NUM.C',
    description: 'Reverses the digits of an integer using a while loop.',
    sampleInput: '4567',
    code: `#include <stdio.h>

int main() {
    int n, rev = 0, rem;
    printf("Enter a number: ");
    scanf("%d", &n);

    while (n != 0) {
        rem = n % 10;
        rev = rev * 10 + rem;
        n = n / 10;
    }
    printf("Reversed Number = %d\\n", rev);
    return 0;
}
`,
  },
  {
    id: 'cb-c-15',
    language: 'c',
    title: 'Check Prime Number',
    filename: 'PRIME_CHECK.C',
    description: 'Tests whether a given number is prime or composite.',
    sampleInput: '17',
    code: `#include <stdio.h>

int main() {
    int n, i, isPrime = 1;
    printf("Enter a number: ");
    scanf("%d", &n);

    if (n <= 1) {
        isPrime = 0;
    } else {
        for (i = 2; i * i <= n; i++) {
            if (n % i == 0) {
                isPrime = 0;
                break;
            }
        }
    }

    if (isPrime) {
        printf("%d is a Prime Number\\n", n);
    } else {
        printf("%d is not a Prime Number\\n", n);
    }
    return 0;
}
`,
  },
];

export const CODE_BANK_CPP: CodeBankProgram[] = [
  {
    id: 'cb-cpp-01',
    language: 'cpp',
    title: 'Area & Perimeter of Rectangle',
    filename: 'RECT_AREA.CPP',
    description: 'Reads length and breadth with cin and prints area and perimeter.',
    sampleInput: '10 5',
    code: `#include <iostream>
using namespace std;

int main() {
    float length, breadth;
    cout << "Enter length and breadth: ";
    cin >> length >> breadth;

    float area = length * breadth;
    float perimeter = 2 * (length + breadth);

    cout << "Area = " << area << endl;
    cout << "Perimeter = " << perimeter << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-02',
    language: 'cpp',
    title: 'Sum of Two Numbers',
    filename: 'SUM_TWO.CPP',
    description: 'Reads two integers using cin and displays their sum.',
    sampleInput: '18 24',
    code: `#include <iostream>
using namespace std;

int main() {
    int a, b;
    cout << "Enter two numbers: ";
    cin >> a >> b;

    cout << "Sum = " << (a + b) << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-03',
    language: 'cpp',
    title: 'Check Even or Odd',
    filename: 'EVEN_ODD.CPP',
    description: 'Checks whether an entered integer is even or odd.',
    sampleInput: '21',
    code: `#include <iostream>
using namespace std;

int main() {
    int n;
    cout << "Enter a number: ";
    cin >> n;

    if (n % 2 == 0) {
        cout << n << " is Even" << endl;
    } else {
        cout << n << " is Odd" << endl;
    }
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-04',
    language: 'cpp',
    title: 'Area & Circumference of Circle',
    filename: 'CIRCLE_AREA.CPP',
    description: 'Computes circle area and circumference from radius.',
    sampleInput: '7',
    code: `#include <iostream>
using namespace std;

int main() {
    const double PI = 3.14;
    double r;
    cout << "Enter radius: ";
    cin >> r;

    cout << "Area = " << (PI * r * r) << endl;
    cout << "Circumference = " << (2 * PI * r) << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-05',
    language: 'cpp',
    title: 'Simple Interest Calculator',
    filename: 'SIMPLE_INT.CPP',
    description: 'Calculates simple interest and total payable amount.',
    sampleInput: '2000 6 3',
    code: `#include <iostream>
using namespace std;

int main() {
    float p, r, t;
    cout << "Enter principal, rate, and time: ";
    cin >> p >> r >> t;

    float si = (p * r * t) / 100.0f;
    cout << "Simple Interest = " << si << endl;
    cout << "Total Amount = " << (p + si) << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-06',
    language: 'cpp',
    title: 'Celsius to Fahrenheit',
    filename: 'TEMP_CONV.CPP',
    description: 'Converts a Celsius temperature reading into Fahrenheit.',
    sampleInput: '25',
    code: `#include <iostream>
using namespace std;

int main() {
    float celsius;
    cout << "Enter temperature in Celsius: ";
    cin >> celsius;

    float fahrenheit = (celsius * 9.0f / 5.0f) + 32.0f;
    cout << celsius << " C = " << fahrenheit << " F" << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-07',
    language: 'cpp',
    title: 'Swap Two Numbers',
    filename: 'SWAP_NUM.CPP',
    description: 'Swaps two integer variables using a temporary variable.',
    sampleInput: '9 31',
    code: `#include <iostream>
using namespace std;

int main() {
    int a, b, temp;
    cout << "Enter two numbers: ";
    cin >> a >> b;

    cout << "Before Swap: a = " << a << ", b = " << b << endl;
    temp = a;
    a = b;
    b = temp;
    cout << "After Swap:  a = " << a << ", b = " << b << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-08',
    language: 'cpp',
    title: 'Largest of Three Numbers',
    filename: 'LARGEST_3.CPP',
    description: 'Finds the largest value among three input numbers.',
    sampleInput: '55 12 78',
    code: `#include <iostream>
using namespace std;

int main() {
    int a, b, c;
    cout << "Enter three numbers: ";
    cin >> a >> b >> c;

    if (a >= b && a >= c) {
        cout << "Largest = " << a << endl;
    } else if (b >= a && b >= c) {
        cout << "Largest = " << b << endl;
    } else {
        cout << "Largest = " << c << endl;
    }
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-09',
    language: 'cpp',
    title: 'Check Leap Year',
    filename: 'LEAP_YEAR.CPP',
    description: 'Checks whether the entered calendar year is a leap year.',
    sampleInput: '2028',
    code: `#include <iostream>
using namespace std;

int main() {
    int year;
    cout << "Enter a year: ";
    cin >> year;

    if ((year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)) {
        cout << year << " is a Leap Year" << endl;
    } else {
        cout << year << " is not a Leap Year" << endl;
    }
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-10',
    language: 'cpp',
    title: 'Multiplication Table',
    filename: 'MULT_TABLE.CPP',
    description: 'Displays multiplication table from 1 to 10 using a loop.',
    sampleInput: '6',
    code: `#include <iostream>
using namespace std;

int main() {
    int n;
    cout << "Enter a number: ";
    cin >> n;

    for (int i = 1; i <= 10; i++) {
        cout << n << " x " << i << " = " << (n * i) << endl;
    }
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-11',
    language: 'cpp',
    title: 'Factorial of a Number',
    filename: 'FACTORIAL.CPP',
    description: 'Calculates factorial (n!) of a positive integer.',
    sampleInput: '6',
    code: `#include <iostream>
using namespace std;

int main() {
    int n;
    long fact = 1;
    cout << "Enter a positive integer: ";
    cin >> n;

    for (int i = 1; i <= n; i++) {
        fact = fact * i;
    }
    cout << "Factorial of " << n << " = " << fact << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-12',
    language: 'cpp',
    title: 'Fibonacci Series',
    filename: 'FIBONACCI.CPP',
    description: 'Prints the first N terms of the Fibonacci series.',
    sampleInput: '8',
    code: `#include <iostream>
using namespace std;

int main() {
    int n, a = 0, b = 1;
    cout << "Enter number of terms: ";
    cin >> n;

    cout << "Fibonacci Series: ";
    for (int i = 1; i <= n; i++) {
        cout << a << " ";
        int next = a + b;
        a = b;
        b = next;
    }
    cout << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-13',
    language: 'cpp',
    title: 'Sum of Digits',
    filename: 'SUM_DIGITS.CPP',
    description: 'Computes the sum of all digits in an integer.',
    sampleInput: '2468',
    code: `#include <iostream>
using namespace std;

int main() {
    int n, sum = 0;
    cout << "Enter a number: ";
    cin >> n;

    while (n > 0) {
        sum = sum + (n % 10);
        n = n / 10;
    }
    cout << "Sum of digits = " << sum << endl;
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-14',
    language: 'cpp',
    title: 'Check Palindrome Number',
    filename: 'PALINDROME.CPP',
    description: 'Checks if a number reads the same forward and backward.',
    sampleInput: '1221',
    code: `#include <iostream>
using namespace std;

int main() {
    int n, original, rev = 0;
    cout << "Enter a number: ";
    cin >> n;

    original = n;
    while (n > 0) {
        rev = rev * 10 + (n % 10);
        n = n / 10;
    }

    if (original == rev) {
        cout << original << " is a Palindrome" << endl;
    } else {
        cout << original << " is not a Palindrome" << endl;
    }
    return 0;
}
`,
  },
  {
    id: 'cb-cpp-15',
    language: 'cpp',
    title: 'Check Prime Number',
    filename: 'PRIME_CHECK.CPP',
    description: 'Checks if an entered integer is a prime number.',
    sampleInput: '29',
    code: `#include <iostream>
using namespace std;

int main() {
    int n;
    bool isPrime = true;
    cout << "Enter a number: ";
    cin >> n;

    if (n <= 1) {
        isPrime = false;
    } else {
        for (int i = 2; i * i <= n; i++) {
            if (n % i == 0) {
                isPrime = false;
                break;
            }
        }
    }

    if (isPrime) {
        cout << n << " is a Prime Number" << endl;
    } else {
        cout << n << " is not a Prime Number" << endl;
    }
    return 0;
}
`,
  },
];
