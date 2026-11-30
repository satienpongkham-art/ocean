// Shim: MQL5 built-ins used by Logic.mqh, for C++ unit tests only.
#pragma once
#include <cmath>
inline double MathAbs(double x) { return std::fabs(x); }
inline double MathMax(double a, double b) { return a > b ? a : b; }
inline double MathMin(double a, double b) { return a < b ? a : b; }
