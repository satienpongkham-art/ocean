//+------------------------------------------------------------------+
//| GoldDaySetup.mq5 - ผู้ช่วยหาจุดเข้าทองคำ (XAUUSD) Setup 1 + 3     |
//| ใช้บนกราฟ M15 เท่านั้น                                            |
//| บัญชีจริง/demo: แจ้งเตือนอย่างเดียว ไม่เปิดและไม่ปิดออเดอร์เองเด็ดขาด |
//| Strategy Tester: จำลองเทรด (magic) เพื่อเก็บสถิติเท่านั้น          |
//| 1 จุด = ราคาขยับ $0.01 เสมอ (ไม่ขึ้นกับจำนวนทศนิยมของโบรก)        |
//+------------------------------------------------------------------+
#property copyright   "GoldDaySetup"
#property version     "1.00"
#property description "ผู้ช่วยหาจุดเข้าทองคำ Setup 1 (ย่อตามเทรนด์) + Setup 3 (เด้งแนว) วันละ 1 สัญญาณ · ไม่เปิดออเดอร์เอง"

#include <Trade\Trade.mqh>
#include "GoldDaySetup/Logic.mqh"
#include "GoldDaySetup/Chart.mqh"

input double   InpLot               = 0.1;      // lot ที่ใช้คำนวณความเสี่ยงและเงินค้ำ (Tester ใช้จำลองเทรด)
input int      InpSLPoints          = 500;      // Stop loss (จุด · 1 จุด = $0.01)
input int      InpTPPoints          = 1000;     // Take profit (จุด · 1 จุด = $0.01)
input bool     InpUseSetup1         = true;     // ใช้ Setup 1 (เข้าตามเทรนด์ตอนราคาย่อ)
input bool     InpUseSetup3         = true;     // ใช้ Setup 3 (เข้าตอนราคาเด้งจากแนว)
input bool     InpSetup3TrendFilter = true;     // Setup 3 ต้องตรงเทรนด์ 4h
input int      InpEmaTrend          = 50;       // EMA ดูเทรนด์ 4h/1h
input int      InpEmaSlopeBars      = 3;        // เทียบ EMA เทรนด์กับกี่แท่งก่อนหน้า
input int      InpEmaPullback       = 20;       // EMA จุดย่อบนกราฟ 15m
input int      InpTouchPoints       = 100;      // ระยะที่ถือว่า "แตะ" EMA/แนว (จุด)
input string   InpStartThai         = "14:00";  // เริ่มหาสัญญาณ (เวลาไทย HH:MM)
input string   InpEndThai           = "24:00";  // หยุดหาสัญญาณ (เวลาไทย HH:MM)
input string   InpForceCloseThai    = "04:00";  // เวลาเตือนให้ปิดออเดอร์ที่ค้าง (เวลาไทย HH:MM)
input int      InpServerGmtOffset   = 2;        // เวลาเซิร์ฟเวอร์โบรกห่างจาก GMT (ชั่วโมง)
input int      InpMaxSpreadPoints   = 50;       // ข้ามสัญญาณเมื่อ spread เกิน (จุด)
input int      InpSwingLookback     = 50;       // หาจุดกลับตัว 4h ย้อนหลังกี่แท่ง
input int      InpSwingCount        = 3;        // จำนวนจุดกลับตัว 4h ล่าสุดที่ใช้ (ต่อฝั่ง)
input bool     InpPush              = true;     // ส่ง push เข้าแอป MT5 บนมือถือ
input long     InpMagic             = 26113001; // Magic number ของไม้จำลองใน Strategy Tester

//--- state
CTrade   trade;                       // ใช้ส่งคำสั่งเฉพาะใน Strategy Tester เท่านั้น
int      g_hEmaH4  = INVALID_HANDLE;
int      g_hEmaH1  = INVALID_HANDLE;
int      g_hEmaM15 = INVALID_HANDLE;
int      g_startMin = 0, g_endMin = 0, g_closeMin = 0;
bool     g_isTester = false;
bool     g_showPanel = true;
datetime g_lastM15Bar = 0, g_lvlD1Time = 0, g_lvlH4Time = 0, g_lastSecond = 0;
datetime g_signalDay = 0, g_tpAlertDay = 0, g_slAlertDay = 0, g_closeAlertDay = 0;
int      g_trendH4 = 0, g_trendH1 = 0;
double   g_levels[];
string   g_gvName = "";

//+------------------------------------------------------------------+
//| "HH:MM" -> นาทีของวัน (24:00 -> 1440) · ผิดรูปแบบคืน -1            |
//+------------------------------------------------------------------+
int ParseHHMM(string s)
  {
   string parts[];
   if(StringSplit(s, (ushort)':', parts) != 2)
      return -1;
   int h = (int)StringToInteger(parts[0]);
   int m = (int)StringToInteger(parts[1]);
   if(h < 0 || h > 24 || m < 0 || m > 59)
      return -1;
   int total = h * 60 + m;
   if(total > 1440)
      return -1;
   return total;
  }

//--- เที่ยงคืนของวันตามเวลาเซิร์ฟเวอร์ (วันเริ่มนับตามแท่งรายวันของโบรก)
datetime DayStart()
  {
   long t = (long)TimeCurrent();
   return (datetime)(t - t % 86400);
  }

//--- เที่ยงคืนของวันตามเวลาไทย (ใช้เป็นคีย์เตือนวันละครั้ง)
datetime ThaiDayKey()
  {
   long t = (long)TimeCurrent() + (long)(7 - InpServerGmtOffset) * 3600;
   return (datetime)(t - t % 86400);
  }

//--- นาทีของวันตามเวลาไทย จากเวลาเซิร์ฟเวอร์ตอนนี้
int ThaiNow()
  {
   MqlDateTime dt;
   TimeToStruct(TimeCurrent(), dt);
   return ThaiMinutes(dt.hour, dt.min, InpServerGmtOffset);
  }

//--- spread ปัจจุบันในหน่วยจุด $0.01
int SpreadPoints()
  {
   return (int)MathRound(SymbolInfoInteger(_Symbol, SYMBOL_SPREAD) * _Point / 0.01);
  }

double ContractSize() { return SymbolInfoDouble(_Symbol, SYMBOL_TRADE_CONTRACT_SIZE); }

string LotText() { return DoubleToString(InpLot, 2); }

//--- แจ้งเตือนใน MT5 + push (ไม่ส่ง push ใน Strategy Tester)
void Notify(string msg)
  {
   Alert(msg);
   if(InpPush && !g_isTester)
      SendNotification(msg);
  }

//--- บัญชีจริง/demo นับไม้ของผู้ใช้ทุก magic · Tester นับเฉพาะไม้จำลอง (InpMagic)
bool MagicCounts(long magic) { return (!g_isTester || magic == InpMagic); }

bool HasPosition()
  {
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0)
         continue;
      if(PositionGetString(POSITION_SYMBOL) == _Symbol && MagicCounts(PositionGetInteger(POSITION_MAGIC)))
         return true;
     }
   return false;
  }

//+------------------------------------------------------------------+
//| อ่าน deal ของวันนี้บน _Symbol: มีไม้เข้าแล้วไหม และกำไร/ขาดทุน     |
//| ที่ปิดแล้ว (OUT/INOUT) เป็นเงิน และเป็นจุด                          |
//| จุด = Σ profit / (volume * contractSize * 0.01)                   |
//+------------------------------------------------------------------+
bool ScanTodayDeals(bool &hadEntry, double &plMoney, double &plPoints)
  {
   hadEntry = false;
   plMoney = 0.0;
   plPoints = 0.0;
   if(!HistorySelect(DayStart(), TimeCurrent()))
      return false;
   double cs = ContractSize();
   int n = HistoryDealsTotal();
   for(int i = 0; i < n; i++)
     {
      ulong deal = HistoryDealGetTicket(i);
      if(deal == 0)
         continue;
      if(HistoryDealGetString(deal, DEAL_SYMBOL) != _Symbol)
         continue;
      if(!MagicCounts(HistoryDealGetInteger(deal, DEAL_MAGIC)))
         continue;
      ENUM_DEAL_ENTRY e = (ENUM_DEAL_ENTRY)HistoryDealGetInteger(deal, DEAL_ENTRY);
      if(e == DEAL_ENTRY_IN || e == DEAL_ENTRY_INOUT)
         hadEntry = true;
      if(e != DEAL_ENTRY_OUT && e != DEAL_ENTRY_INOUT)
         continue;
      double profit = HistoryDealGetDouble(deal, DEAL_PROFIT);
      double vol = HistoryDealGetDouble(deal, DEAL_VOLUME);
      plMoney += profit + HistoryDealGetDouble(deal, DEAL_SWAP) + HistoryDealGetDouble(deal, DEAL_COMMISSION);
      if(vol > 0.0 && cs > 0.0)
         plPoints += profit / (vol * cs * 0.01);
     }
   return true;
  }

//+------------------------------------------------------------------+
//| วันนี้ใช้ไม้ไปแล้วหรือยัง                                         |
//| ทั้งสองแบบ: ส่งสัญญาณแล้ววันนี้ (g_signalDay ในหน่วยความจำ)        |
//| จริง/demo: หรือส่งสัญญาณแล้ว (GlobalVariable รอดการรีสตาร์ต) หรือผู้ใช้เปิดไม้ |
//|            บน _Symbol วันนี้ (deal เข้า) หรือยังมีไม้ค้าง (ทุก magic) |
//| Tester   : deal เข้า/ไม้ค้างของไม้จำลอง (InpMagic)                 |
//| อ่านประวัติไม่ได้ = ถือว่าใช้แล้ว เพื่อความปลอดภัย                  |
//+------------------------------------------------------------------+
bool UsedToday()
  {
   if(g_signalDay == DayStart())
      return true;
   if(!g_isTester && GlobalVariableCheck(g_gvName) &&
      (long)GlobalVariableGet(g_gvName) == (long)DayStart())
      return true;
   if(HasPosition())
      return true;
   bool hadEntry = false;
   double plMoney = 0.0, plPoints = 0.0;
   if(!ScanTodayDeals(hadEntry, plMoney, plPoints))
      return true;
   return hadEntry;
  }

//--- เรียกหลังส่งสัญญาณทุกครั้ง ทั้งบัญชีจริงและ Tester (1 สัญญาณต่อวัน)
void MarkUsedToday()
  {
   g_signalDay = DayStart();
   GlobalVariableSet(g_gvName, (double)(long)DayStart());
   GlobalVariablesFlush();
  }

//+------------------------------------------------------------------+
//| ช่วงบังคับปิด (04:00-14:00 ไทย)                                   |
//| จริง/demo: ไม่ปิดอะไรเอง · ถ้าผู้ใช้มีไม้ทองค้าง เตือนวันละครั้ง     |
//| Tester   : ปิดไม้จำลองของ EA นี้ (symbol + InpMagic)               |
//+------------------------------------------------------------------+
void ForceCloseCheck()
  {
   if(!ShouldForceClose(ThaiNow(), g_closeMin, g_startMin))
      return;
   if(!g_isTester)
     {
      if(g_closeAlertDay != ThaiDayKey() && HasPosition())
        {
         g_closeAlertDay = ThaiDayKey();
         Notify("[GoldDaySetup] ถึงเวลา " + InpForceCloseThai + " แล้ว ควรปิดออเดอร์ทองที่ค้างอยู่ (day trade)");
        }
      return;
     }
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0 || PositionGetString(POSITION_SYMBOL) != _Symbol ||
         PositionGetInteger(POSITION_MAGIC) != InpMagic)
         continue;
      if(trade.PositionClose(ticket))
         PrintFormat("[GoldDaySetup] ปิดไม้จำลอง #%I64u ตามเวลาบังคับปิด", ticket);
      else
         PrintFormat("[GoldDaySetup] ปิดไม้จำลอง #%I64u ไม่สำเร็จ retcode=%u", ticket, trade.ResultRetcode());
     }
  }

//--- เงินค้ำที่ต้องใช้สำหรับ InpLot, เงินค้ำว่าง, lot สูงสุดที่เปิดได้ (ที่ราคา ask)
bool MarginInfo(double &req, double &freeM, double &maxLot)
  {
   req = 0.0;
   maxLot = 0.0;
   freeM = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   double per1 = 0.0;
   if(ask <= 0.0 || !OrderCalcMargin(ORDER_TYPE_BUY, _Symbol, InpLot, ask, req) ||
      !OrderCalcMargin(ORDER_TYPE_BUY, _Symbol, 1.0, ask, per1))
      return false;
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   if(per1 > 0.0 && step > 0.0 && freeM > 0.0)
      maxLot = MathFloor(freeM / per1 / step + 1e-9) * step;
   return true;
  }

string MarginWarning(double req, double freeM, double maxLot)
  {
   return StringFormat("เงินค้ำไม่พอสำหรับ %s lot (ต้องใช้ $%.2f มี $%.2f) เปิดได้สูงสุด %s lot",
                       LotText(), req, freeM, DoubleToString(maxLot, 2));
  }

string RiskLine()
  {
   double risk = PointsToPrice(InpSLPoints) * InpLot * ContractSize();
   return StringFormat("ถ้าโดน stop เสีย ≈ $%.2f ที่ %s lot", risk, LotText());
  }

//--- เตือนเมื่อกำไร/ขาดทุนของวันถึงเป้าหรือครบ stop (วันละครั้งต่อแบบ)
//    เผื่อ 0.5 จุดสำหรับเศษทศนิยมเมื่อปิดตรงราคา TP/SL พอดี
void CheckDailyLimits(double plPoints)
  {
   datetime day = DayStart();
   if(plPoints >= InpTPPoints - 0.5 && g_tpAlertDay != day)
     {
      g_tpAlertDay = day;
      Notify(StringFormat("[GoldDaySetup] ถึงเป้ากำไร %d จุดแล้ว หยุดเทรดวันนี้", InpTPPoints));
     }
   if(plPoints <= -InpSLPoints + 0.5 && g_slAlertDay != day)
     {
      g_slAlertDay = day;
      Notify(StringFormat("[GoldDaySetup] ขาดทุนครบ %d จุดแล้ว หยุดเทรดวันนี้", InpSLPoints));
     }
  }

//--- ทิศเทรนด์ของ timeframe จากแท่งที่ปิดแล้ว (close[1], ema[1], ema[1+slope])
bool GetTrend(int handle, ENUM_TIMEFRAMES tf, int &dir)
  {
   double ema[];
   ArraySetAsSeries(ema, true);
   int need = InpEmaSlopeBars + 2;
   if(CopyBuffer(handle, 0, 0, need, ema) < need)
      return false;
   double c = iClose(_Symbol, tf, 1);
   if(c <= 0.0)
      return false;
   dir = TrendDir(c, ema[1], ema[1 + InpEmaSlopeBars]);
   return true;
  }

void AddLevel(string name, double price, color clr)
  {
   int n = ArraySize(g_levels);
   ArrayResize(g_levels, n + 1);
   g_levels[n] = price;
   ChartDrawLevel(name, price, clr);
  }

//+------------------------------------------------------------------+
//| หาแนว Setup 3 ใหม่เมื่อขึ้นแท่ง D1 หรือ H4 ใหม่ แล้ววาดเส้น        |
//| คืน true เมื่อแนวที่เก็บไว้เป็นของแท่ง D1/H4 ปัจจุบัน              |
//+------------------------------------------------------------------+
bool UpdateLevels()
  {
   datetime d1 = iTime(_Symbol, PERIOD_D1, 0);
   datetime h4 = iTime(_Symbol, PERIOD_H4, 0);
   if(d1 == 0 || h4 == 0)
      return false;
   if(d1 == g_lvlD1Time && h4 == g_lvlH4Time)
      return true;

   double pdh = iHigh(_Symbol, PERIOD_D1, 1);
   double pdl = iLow(_Symbol, PERIOD_D1, 1);
   double hi[], lo[];
   ArraySetAsSeries(hi, true);
   ArraySetAsSeries(lo, true);
   int need = InpSwingLookback + 3;
   int nh = CopyHigh(_Symbol, PERIOD_H4, 0, need, hi);
   int nl = CopyLow(_Symbol, PERIOD_H4, 0, need, lo);
   if(pdh <= 0.0 || pdl <= 0.0 || nh < 6 || nl < 6)
      return false; // ข้อมูลยังไม่พร้อม ลองใหม่แท่งหน้า

   ArrayResize(g_levels, 0);
   ChartClearLevels();
   AddLevel("PDH", pdh, clrGold);
   AddLevel("PDL", pdl, clrGold);

   // แท่ง 1..i+2 ปิดแล้ว · ไล่จากแท่งใหม่ไปเก่า · แท่งกลาง = ตัวที่ 3
   int last = (int)MathMin(InpSwingLookback, MathMin(nh, nl) - 3);
   int foundH = 0, foundL = 0;
   for(int i = 3; i <= last && (foundH < InpSwingCount || foundL < InpSwingCount); i++)
     {
      if(foundH < InpSwingCount && IsSwingHigh(hi[i + 2], hi[i + 1], hi[i], hi[i - 1], hi[i - 2]))
        {
         foundH++;
         AddLevel("H4H" + IntegerToString(foundH), hi[i], clrDodgerBlue);
        }
      if(foundL < InpSwingCount && IsSwingLow(lo[i + 2], lo[i + 1], lo[i], lo[i - 1], lo[i - 2]))
        {
         foundL++;
         AddLevel("H4L" + IntegerToString(foundL), lo[i], clrDodgerBlue);
        }
     }
   g_lvlD1Time = d1;
   g_lvlH4Time = h4;
   return true;
  }

//+------------------------------------------------------------------+
//| จำลองเทรดใน Strategy Tester เท่านั้น (บัญชีจริง/demo ออกทันที)      |
//| วันนั้นถูก mark ว่าใช้แล้วก่อนเรียกเสมอ: ถ้าเปิดไม่ได้ (lot ไม่ตรง / |
//| เงินค้ำไม่พอ / stop ใกล้เกิน / ส่งคำสั่งไม่ผ่าน) วันนั้นจบที่สัญญาณ  |
//| + บันทึกเหตุผล ไม่ลองใหม่ในแท่งถัดไป                               |
//+------------------------------------------------------------------+
void SimulateTrade(int dir, double entry, double sl, double tp, string setupName)
  {
   if(!g_isTester)
      return; // ผู้ช่วยเท่านั้น: ไม่ส่งคำสั่งบนบัญชีจริง/demo

   // lot มาจาก InpLot เท่านั้น: ปัดตามขั้นของโบรก ถ้าไม่ตรง InpLot = ไม่เปิด
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double vmin = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double vmax = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   double lot = (step > 0.0) ? MathRound(InpLot / step) * step : InpLot;
   lot = NormalizeDouble(MathMax(vmin, MathMin(vmax, lot)), 8);
   if(!LotIsExact(lot, InpLot))
     {
      PrintFormat("[GoldDaySetup] ไม่เปิดไม้: lot ที่โบรกยอม (%.8g) ไม่ตรงกับ %.8g (min %.8g step %.8g max %.8g)",
                  lot, InpLot, vmin, step, vmax);
      return;
     }

   double margin = 0.0;
   ENUM_ORDER_TYPE orderType = (dir > 0) ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   if(!OrderCalcMargin(orderType, _Symbol, lot, entry, margin) ||
      margin > AccountInfoDouble(ACCOUNT_MARGIN_FREE))
     {
      PrintFormat("[GoldDaySetup] ไม่เปิดไม้: เงินไม่พอค้ำออเดอร์ %s lot (ต้องใช้ $%.2f มี $%.2f)",
                  LotText(), margin, AccountInfoDouble(ACCOUNT_MARGIN_FREE));
      return;
     }

   // ระยะ stop ขั้นต่ำของโบรก (วัดจากฝั่งราคาที่ใช้ปิด จึงหัก spread) · ไม่แก้ระยะ stop เอง
   double minDist = (double)SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;
   double spread = SymbolInfoDouble(_Symbol, SYMBOL_ASK) - SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if(PointsToPrice(InpSLPoints) - spread < minDist || PointsToPrice(InpTPPoints) < minDist)
     {
      PrintFormat("[GoldDaySetup] ไม่เปิดไม้: stop/เป้าใกล้กว่าระยะขั้นต่ำที่โบรกยอม (%.5f)", minDist);
      return;
     }
   if(sl <= 0.0 || tp <= 0.0)
     {
      Print("[GoldDaySetup] ไม่เปิดไม้: ไม่มี stop loss หรือ take profit");
      return;
     }

   string comment = "GDS " + setupName;
   bool ok = (dir > 0) ? trade.Buy(lot, _Symbol, 0.0, sl, tp, comment)
                       : trade.Sell(lot, _Symbol, 0.0, sl, tp, comment);
   uint rc = trade.ResultRetcode();
   if(!ok || (rc != TRADE_RETCODE_DONE && rc != TRADE_RETCODE_PLACED))
      PrintFormat("[GoldDaySetup] ส่งคำสั่งไม่สำเร็จ retcode=%u %s", rc, trade.ResultRetcodeDescription());
  }

//--- เจอสัญญาณ: วาด แจ้งเตือน (ส่งเสมอแม้เงินค้ำไม่พอ) และจำลองเทรดถ้าอยู่ใน Tester
void ExecuteSignal(int dir, string setupName)
  {
   double entry = (dir > 0) ? SymbolInfoDouble(_Symbol, SYMBOL_ASK) : SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if(entry <= 0.0)
      return;
   double sl = 0.0, tp = 0.0;
   ComputeStops(dir, entry, InpSLPoints, InpTPPoints, sl, tp);
   sl = NormalizeDouble(sl, _Digits);
   tp = NormalizeDouble(tp, _Digits);

   ChartDrawSignal(iTime(_Symbol, PERIOD_M15, 0), dir, entry, sl, tp, setupName);
   string msg = StringFormat("[GoldDaySetup] %s %s %s @%s SL %s TP %s",
                             setupName, (dir > 0) ? "BUY" : "SELL", _Symbol,
                             DoubleToString(entry, _Digits), DoubleToString(sl, _Digits),
                             DoubleToString(tp, _Digits));
   msg += "\n" + RiskLine();
   double req = 0.0, freeM = 0.0, maxLot = 0.0;
   if(MarginInfo(req, freeM, maxLot) && freeM < req)
      msg += "\n" + MarginWarning(req, freeM, maxLot);
   Notify(msg);
   MarkUsedToday(); // ทุกกรณี ทั้งจริงและ Tester: วันนี้จบที่สัญญาณนี้ (แม้เงินค้ำไม่พอ)

   if(g_isTester)
      SimulateTrade(dir, entry, sl, tp, setupName);
  }

//+------------------------------------------------------------------+
//| ทำงานครั้งเดียวต่อแท่ง M15 ใหม่                                   |
//| firstBar = แท่งแรกหลังใส่ EA: อัปเดตเทรนด์/แนวอย่างเดียว ไม่หา      |
//| สัญญาณ (กันแจ้งเตือนช้ากลางแท่งเมื่อใส่ EA ระหว่างแท่ง)            |
//+------------------------------------------------------------------+
void OnNewBar(bool firstBar)
  {
   int h4 = 0, h1 = 0;
   bool trendOk = GetTrend(g_hEmaH4, PERIOD_H4, h4) && GetTrend(g_hEmaH1, PERIOD_H1, h1);
   if(trendOk)
     {
      g_trendH4 = h4;
      g_trendH1 = h1;
     }
   bool levelsOk = UpdateLevels();
   if(firstBar)
      return;

   if(UsedToday())
      return;
   if(!InWindow(ThaiNow(), g_startMin, g_endMin))
      return;
   int spreadPts = SpreadPoints();
   if(!SpreadOk(spreadPts, InpMaxSpreadPoints))
     {
      PrintFormat("[GoldDaySetup] ข้ามแท่งนี้: spread %d จุด เกิน %d", spreadPts, InpMaxSpreadPoints);
      return;
     }
   if(!trendOk)
      return; // ข้อมูล EMA ยังไม่พร้อม

   MqlRates r[];
   ArraySetAsSeries(r, true);
   if(CopyRates(_Symbol, PERIOD_M15, 1, 2, r) < 2)
      return;
   double ema[];
   ArraySetAsSeries(ema, true);
   if(CopyBuffer(g_hEmaM15, 0, 1, 1, ema) < 1)
      return;
   double touch = PointsToPrice(InpTouchPoints);
   // r[0] = แท่งที่เพิ่งปิด (bar 1) · r[1] = แท่งก่อนหน้า (bar 2)

   int s1 = 0, s3 = 0;
   if(InpUseSetup1)
      s1 = Setup1Signal(ConfirmedTrend(h4, h1), r[0].open, r[0].high, r[0].low, r[0].close,
                        r[1].open, r[1].close, ema[0], touch);
   if(InpUseSetup3 && levelsOk)
      for(int i = 0; i < ArraySize(g_levels) && s3 == 0; i++)
         s3 = Setup3Signal(g_levels[i], h4, InpSetup3TrendFilter,
                           r[0].open, r[0].high, r[0].low, r[0].close, r[1].open, r[1].close, touch);

   int dir = PickSignal(s1, s3);
   if(dir == 0)
      return;
   ExecuteSignal(dir, (s1 != 0) ? "Setup1" : "Setup3");
  }

string TrendText(int d)
  {
   if(d > 0)
      return "ขึ้น";
   if(d < 0)
      return "ลง";
   return "ไม่มีเทรนด์";
  }

void RefreshPanel(double plMoney, double plPoints)
  {
   string modeText = g_isTester ? "ทดสอบย้อนหลัง (จำลองเทรด)" : "ผู้ช่วย (ไม่เปิดออเดอร์เอง)";
   string usedText = UsedToday() ? "ใช้ไม้แล้ว" : "ยังว่าง";
   string marginText = "คำนวณเงินค้ำไม่ได้\nlot สูงสุดที่เปิดได้: -";
   double req = 0.0, freeM = 0.0, maxLot = 0.0;
   if(MarginInfo(req, freeM, maxLot))
     {
      marginText = StringFormat("เงินค้ำ %s lot: $%.2f / ว่าง $%.2f", LotText(), req, freeM)
                   + "\nlot สูงสุดที่เปิดได้: " + DoubleToString(maxLot, 2)
                   + ((freeM < req) ? " (ไม่พอ!)" : "");
     }
   string txt = "GoldDaySetup " + _Symbol + "\n"
                + "โหมด: " + modeText + "\n"
                + "เทรนด์ 4h: " + TrendText(g_trendH4) + " | 1h: " + TrendText(g_trendH1) + "\n"
                + "วันนี้: " + usedText + "\n"
                + "Spread: " + IntegerToString(SpreadPoints()) + " จุด (สูงสุด "
                + IntegerToString(InpMaxSpreadPoints) + ")\n"
                + StringFormat("กำไร/ขาดทุนวันนี้: $%.2f (%.0f จุด)", plMoney, plPoints) + "\n"
                + RiskLine() + "\n"
                + marginText;
   ChartUpdatePanel(txt);
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   if(_Period != PERIOD_M15)
     {
      Alert("[GoldDaySetup] ใช้ได้เฉพาะกราฟ M15 เท่านั้น กรุณาเปลี่ยนกราฟเป็น M15 แล้วใส่ EA ใหม่");
      return INIT_PARAMETERS_INCORRECT;
     }
   g_startMin = ParseHHMM(InpStartThai);
   g_endMin   = ParseHHMM(InpEndThai);
   g_closeMin = ParseHHMM(InpForceCloseThai);
   if(g_startMin < 0 || g_endMin < 0 || g_closeMin < 0)
     {
      Alert("[GoldDaySetup] รูปแบบเวลาไม่ถูกต้อง ต้องเป็น HH:MM เช่น 14:00 หรือ 24:00");
      return INIT_PARAMETERS_INCORRECT;
     }
   if(InpLot <= 0.0 || InpSLPoints <= 0 || InpTPPoints <= 0 || InpEmaTrend < 1 ||
      InpEmaSlopeBars < 1 || InpEmaPullback < 1 || InpTouchPoints < 0 ||
      InpMaxSpreadPoints < 0 || InpSwingLookback < 3 || InpSwingCount < 0)
     {
      Alert("[GoldDaySetup] ค่าตั้งไม่ถูกต้อง: lot, stop, เป้า และค่า EMA ต้องมากกว่า 0 · หาจุดกลับตัวย้อนหลังอย่างน้อย 3 แท่ง");
      return INIT_PARAMETERS_INCORRECT;
     }

   g_isTester  = (MQLInfoInteger(MQL_TESTER) != 0);
   g_showPanel = !g_isTester || (MQLInfoInteger(MQL_VISUAL_MODE) != 0);

   g_hEmaH4  = iMA(_Symbol, PERIOD_H4,  InpEmaTrend,    0, MODE_EMA, PRICE_CLOSE);
   g_hEmaH1  = iMA(_Symbol, PERIOD_H1,  InpEmaTrend,    0, MODE_EMA, PRICE_CLOSE);
   g_hEmaM15 = iMA(_Symbol, PERIOD_M15, InpEmaPullback, 0, MODE_EMA, PRICE_CLOSE);
   if(g_hEmaH4 == INVALID_HANDLE || g_hEmaH1 == INVALID_HANDLE || g_hEmaM15 == INVALID_HANDLE)
     {
      Alert("[GoldDaySetup] สร้าง EMA ไม่สำเร็จ error=" + IntegerToString(GetLastError()));
      return INIT_FAILED;
     }

   trade.SetExpertMagicNumber((ulong)InpMagic);
   trade.SetTypeFillingBySymbol(_Symbol);

   // ค่า global ไม่ถูกล้างเมื่อเปลี่ยนค่าตั้ง จึงรีเซ็ตเองทุกครั้ง
   g_gvName = "GDS_" + _Symbol + "_lastSignalDay";
   g_lastM15Bar = 0;
   g_lvlD1Time = 0;
   g_lvlH4Time = 0;
   g_lastSecond = 0;
   g_signalDay = 0;
   g_tpAlertDay = 0;
   g_slAlertDay = 0;
   g_closeAlertDay = 0;
   g_trendH4 = 0;
   g_trendH1 = 0;
   ArrayResize(g_levels, 0);
   return INIT_SUCCEEDED;
  }

void OnDeinit(const int reason)
  {
   if(g_hEmaH4 != INVALID_HANDLE)
      IndicatorRelease(g_hEmaH4);
   if(g_hEmaH1 != INVALID_HANDLE)
      IndicatorRelease(g_hEmaH1);
   if(g_hEmaM15 != INVALID_HANDLE)
      IndicatorRelease(g_hEmaM15);
   g_hEmaH4 = INVALID_HANDLE;
   g_hEmaH1 = INVALID_HANDLE;
   g_hEmaM15 = INVALID_HANDLE;
   ChartRemoveAll();
  }

void OnTick()
  {
   ForceCloseCheck();

   datetime bar = iTime(_Symbol, PERIOD_M15, 0);
   if(bar != 0 && bar != g_lastM15Bar)
     {
      bool firstBar = (g_lastM15Bar == 0);
      g_lastM15Bar = bar;
      OnNewBar(firstBar);
     }

   // สถิติของวัน + panel อย่างมากวินาทีละครั้ง
   datetime now = TimeCurrent();
   if(now != g_lastSecond)
     {
      g_lastSecond = now;
      bool hadEntry = false;
      double plMoney = 0.0, plPoints = 0.0;
      if(ScanTodayDeals(hadEntry, plMoney, plPoints))
         CheckDailyLimits(plPoints);
      if(g_showPanel)
         RefreshPanel(plMoney, plPoints);
     }
  }
//+------------------------------------------------------------------+
