//+------------------------------------------------------------------+
//| Logic.mqh - ตรรกะล้วน (pure logic) ของ GoldDaySetup               |
//| หมายเหตุ: ไฟล์นี้ต้องเขียนให้เข้ากันได้ทั้ง MQL5 และ C++17         |
//| (ใช้ทดสอบด้วย g++) ห้ามใช้ input, array, string หรือฟังก์ชัน      |
//| เฉพาะ MQL5 นอกจาก MathAbs/MathMax/MathMin                         |
//+------------------------------------------------------------------+
#ifndef GDS_LOGIC_MQH
#define GDS_LOGIC_MQH

#define GDS_PRICE_PER_POINT 0.01

double PointsToPrice(int points) { return points * GDS_PRICE_PER_POINT; }

int TrendDir(double close, double ema, double emaPrev)
{
   if(close > ema && ema > emaPrev) return 1;
   if(close < ema && ema < emaPrev) return -1;
   return 0;
}

int ConfirmedTrend(int dirH4, int dirH1)
{
   if(dirH4 == dirH1 && dirH4 != 0) return dirH4;
   return 0;
}

bool IsBullRejection(double o, double h, double l, double c, double po, double pc)
{
   if(!(c > o)) return false;
   if(MathMin(o, c) - l >= c - o) return true;
   return (c >= MathMax(po, pc) && o <= MathMin(po, pc));
}

bool IsBearRejection(double o, double h, double l, double c, double po, double pc)
{
   if(!(c < o)) return false;
   if(h - MathMax(o, c) >= o - c) return true;
   return (c <= MathMin(po, pc) && o >= MathMax(po, pc));
}

int Setup1Signal(int trend, double o, double h, double l, double c,
                 double po, double pc, double ema20, double touch)
{
   if(trend == 1 && l <= ema20 + touch && c > ema20 && IsBullRejection(o, h, l, c, po, pc)) return 1;
   if(trend == -1 && h >= ema20 - touch && c < ema20 && IsBearRejection(o, h, l, c, po, pc)) return -1;
   return 0;
}

int Setup3Signal(double level, int trendFilterDir, bool filterOn,
                 double o, double h, double l, double c,
                 double po, double pc, double touch)
{
   if(l <= level + touch && c > level && IsBullRejection(o, h, l, c, po, pc)
      && (!filterOn || trendFilterDir == 1)) return 1;
   if(h >= level - touch && c < level && IsBearRejection(o, h, l, c, po, pc)
      && (!filterOn || trendFilterDir == -1)) return -1;
   return 0;
}

bool IsSwingHigh(double h0, double h1, double h2, double h3, double h4)
{
   return (h2 > h0 && h2 > h1 && h2 > h3 && h2 > h4);
}

bool IsSwingLow(double l0, double l1, double l2, double l3, double l4)
{
   return (l2 < l0 && l2 < l1 && l2 < l3 && l2 < l4);
}

int ThaiMinutes(int serverHour, int serverMinute, int serverGmtOffset)
{
   int m = (serverHour * 60 + serverMinute - serverGmtOffset * 60 + 420) % 1440;
   if(m < 0) m += 1440;
   return m;
}

bool InWindow(int minute, int startMin, int endMin)
{
   if(endMin <= startMin) return (minute >= startMin || minute < endMin);
   return (minute >= startMin && minute < endMin);
}

bool ShouldForceClose(int thaiMin, int closeMin, int startMin)
{
   return InWindow(thaiMin, closeMin, startMin);
}

bool SpreadOk(int spreadPoints, int maxSpreadPoints) { return spreadPoints <= maxSpreadPoints; }

int PickSignal(int s1, int s3) { return (s1 != 0) ? s1 : s3; }

void ComputeStops(int dir, double entry, int slPts, int tpPts, double &sl, double &tp)
{
   double slD = PointsToPrice(slPts);
   double tpD = PointsToPrice(tpPts);
   if(dir > 0) { sl = entry - slD; tp = entry + tpD; }
   else        { sl = entry + slD; tp = entry - tpD; }
}

bool LotIsExact(double normalizedLot, double wanted)
{
   return MathAbs(normalizedLot - wanted) < 1e-9;
}

#endif
