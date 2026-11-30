//+------------------------------------------------------------------+
//| Chart.mqh - chart levels, signal markers, status panel (MQL5)    |
//+------------------------------------------------------------------+
#ifndef GDS_CHART_MQH
#define GDS_CHART_MQH

#define GDS_PREFIX     "GDS_"
#define GDS_LVL_PREFIX "GDS_LVL_"
#define GDS_PNL_PREFIX "GDS_PNL_"

// number of panel lines currently drawn (to delete stale ones)
int g_gdsPanelLines = 0;

//--- horizontal dashed level line
void ChartDrawLevel(string name, double price, color clr)
  {
   string obj = GDS_LVL_PREFIX + name;
   if(ObjectFind(0, obj) >= 0)
     {
      ObjectSetDouble(0, obj, OBJPROP_PRICE, price);
     }
   else
     {
      if(!ObjectCreate(0, obj, OBJ_HLINE, 0, 0, price))
         return;
     }
   ObjectSetInteger(0, obj, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, obj, OBJPROP_STYLE, STYLE_DASH);
   ObjectSetInteger(0, obj, OBJPROP_WIDTH, 1);
   ObjectSetInteger(0, obj, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, obj, OBJPROP_HIDDEN, true);
   ObjectSetString(0, obj, OBJPROP_TEXT, name);
   ChartRedraw(0);
  }

//--- delete all level lines
void ChartClearLevels()
  {
   ObjectsDeleteAll(0, GDS_LVL_PREFIX);
   ChartRedraw(0);
  }

//--- one trend segment from t1 to t2 at a fixed price
void GdsDrawSegment(string name, datetime t1, datetime t2, double price, color clr)
  {
   if(ObjectFind(0, name) >= 0)
     {
      ObjectSetInteger(0, name, OBJPROP_TIME, 0, t1);
      ObjectSetDouble(0, name, OBJPROP_PRICE, 0, price);
      ObjectSetInteger(0, name, OBJPROP_TIME, 1, t2);
      ObjectSetDouble(0, name, OBJPROP_PRICE, 1, price);
     }
   else
     {
      if(!ObjectCreate(0, name, OBJ_TREND, 0, t1, price, t2, price))
         return;
     }
   ObjectSetInteger(0, name, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, name, OBJPROP_STYLE, STYLE_SOLID);
   ObjectSetInteger(0, name, OBJPROP_WIDTH, 1);
   ObjectSetInteger(0, name, OBJPROP_RAY_RIGHT, false);
   ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, name, OBJPROP_HIDDEN, true);
  }

//--- signal arrow + entry/SL/TP segments (t -> t+4h)
void ChartDrawSignal(datetime t, int dir, double entry, double sl, double tp, string setupName)
  {
   string base = GDS_PREFIX + "SIG_" + IntegerToString((long)t) + "_";
   string arrow = base + "ARW";
   datetime t2 = t + 4 * 3600;

   if(ObjectFind(0, arrow) >= 0)
     {
      ObjectSetInteger(0, arrow, OBJPROP_TIME, 0, t);
      ObjectSetDouble(0, arrow, OBJPROP_PRICE, 0, entry);
     }
   else
     {
      if(!ObjectCreate(0, arrow, OBJ_ARROW, 0, t, entry))
         return;
     }
   ObjectSetInteger(0, arrow, OBJPROP_ARROWCODE, (dir > 0) ? 233 : 234);
   ObjectSetInteger(0, arrow, OBJPROP_COLOR, (dir > 0) ? clrLime : clrRed);
   ObjectSetInteger(0, arrow, OBJPROP_WIDTH, 2);
   ObjectSetInteger(0, arrow, OBJPROP_ANCHOR, (dir > 0) ? ANCHOR_TOP : ANCHOR_BOTTOM);
   ObjectSetInteger(0, arrow, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, arrow, OBJPROP_HIDDEN, true);
   ObjectSetString(0, arrow, OBJPROP_TEXT, setupName);
   ObjectSetString(0, arrow, OBJPROP_TOOLTIP, setupName);

   GdsDrawSegment(base + "ENTRY", t, t2, entry, clrWhite);
   GdsDrawSegment(base + "SL",    t, t2, sl,    clrRed);
   GdsDrawSegment(base + "TP",    t, t2, tp,    clrLime);
   ChartRedraw(0);
  }

//--- multi-line status panel, top-left
void ChartUpdatePanel(string text)
  {
   string lines[];
   int n = StringSplit(text, (ushort)'\n', lines);
   if(n < 0)
      n = 0;

   for(int i = 0; i < n; i++)
     {
      string name = GDS_PNL_PREFIX + IntegerToString(i);
      if(ObjectFind(0, name) < 0)
        {
         if(!ObjectCreate(0, name, OBJ_LABEL, 0, 0, 0))
            continue;
        }
      ObjectSetInteger(0, name, OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, name, OBJPROP_ANCHOR, ANCHOR_LEFT_UPPER);
      ObjectSetInteger(0, name, OBJPROP_XDISTANCE, 10);
      ObjectSetInteger(0, name, OBJPROP_YDISTANCE, 20 + i * 16);
      ObjectSetInteger(0, name, OBJPROP_COLOR, clrWhite);
      ObjectSetInteger(0, name, OBJPROP_FONTSIZE, 9);
      ObjectSetString(0, name, OBJPROP_FONT, "Tahoma");
      ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, name, OBJPROP_HIDDEN, true);
      ObjectSetString(0, name, OBJPROP_TEXT, lines[i]);
     }

   // remove stale lines
   for(int j = n; j < g_gdsPanelLines; j++)
      ObjectDelete(0, GDS_PNL_PREFIX + IntegerToString(j));
   g_gdsPanelLines = n;
   ChartRedraw(0);
  }

//--- remove everything this EA drew
void ChartRemoveAll()
  {
   ObjectsDeleteAll(0, GDS_PREFIX);
   g_gdsPanelLines = 0;
   ChartRedraw(0);
  }

#endif
