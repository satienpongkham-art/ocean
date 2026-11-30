#include <cstdio>
#include <cmath>
#include "mql_shim.h"
#include "../GoldDaySetup/Logic.mqh"

static int g_fail = 0;
#define CHECK(cond) do { if(!(cond)) { std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond); g_fail++; } } while(0)
#define NEAR(a,b) CHECK(std::fabs((a)-(b)) < 1e-9)

void test_points_to_price(){ NEAR(PointsToPrice(500),5.0); NEAR(PointsToPrice(1000),10.0); }

void test_trend(){
  CHECK(TrendDir(2010,2000,1995)==1); CHECK(TrendDir(1990,2000,2005)==-1); CHECK(TrendDir(2010,2000,2005)==0);
  CHECK(ConfirmedTrend(1,1)==1); CHECK(ConfirmedTrend(1,-1)==0); CHECK(ConfirmedTrend(0,0)==0);
  CHECK(ConfirmedTrend(-1,-1)==-1);
}

void test_rejection(){
  CHECK(IsBullRejection(2000,2003,1994,2002,2001,1999));   // pin bar
  CHECK(!IsBullRejection(2002,2003,1999,2000.5,2001,1999)); // bear candle
  CHECK(IsBullRejection(1998,2004,1997,2003,2001,1999));   // engulfing
  CHECK(IsBearRejection(2000,2006,1997,1998,1999,2001));   // bear pin
  CHECK(IsBearRejection(2002,2003,1996,1997,1999,2001));   // bear engulfing
  CHECK(!IsBearRejection(1998,2004,1997,2003,2001,1999));  // bull candle
}

void test_setup1(){
  CHECK(Setup1Signal(1,2000.5,2003,2000.2,2002.5,2001.0,2000.6,2000,1.0)==1);
  CHECK(Setup1Signal(0,2000.5,2003,2000.2,2002.5,2001.0,2000.6,2000,1.0)==0);
  CHECK(Setup1Signal(1,2001.6,2004,2001.5,2003.5,2002.0,2001.6,2000,1.0)==0);
  CHECK(Setup1Signal(1,1999.0,2000.5,1998.0,1999.8,2000.2,1999.0,2000,1.0)==0);
  CHECK(Setup1Signal(-1,1999.5,1999.8,1997.0,1997.5,1999.0,1999.4,2000,1.0)==-1);
}

void test_setup3_buy_at_support(){
  CHECK(Setup3Signal(1990,1,true,1990.5,1993,1989.5,1992.5,1991.0,1990.6,1.0)==1);
}
void test_setup3_sell_at_resistance(){
  CHECK(Setup3Signal(2010,-1,true,2009.5,2010.5,2007.0,2007.5,2009.0,2009.4,1.0)==-1);
}
void test_setup3_filter_blocks_without_trend(){
  CHECK(Setup3Signal(1990,0,true,1990.5,1993,1989.5,1992.5,1991.0,1990.6,1.0)==0);
  CHECK(Setup3Signal(1990,0,false,1990.5,1993,1989.5,1992.5,1991.0,1990.6,1.0)==1);
}

void test_swings(){
  CHECK(IsSwingHigh(1,2,5,3,4)); CHECK(!IsSwingHigh(1,5,5,3,4));
  CHECK(IsSwingLow(5,4,1,3,4)); CHECK(!IsSwingLow(5,1,1,3,4));
}

void test_thai_minutes(){
  CHECK(ThaiMinutes(9,0,2)==14*60); CHECK(ThaiMinutes(23,0,2)==4*60); CHECK(ThaiMinutes(19,30,3)==23*60+30);
  CHECK(ThaiMinutes(0,0,10)==0*60+ (420-600+1440)%1440); // negative wrap
}

void test_in_window_edges(){
  CHECK(InWindow(1439,840,1440)); CHECK(!InWindow(0,840,1440));
  CHECK(InWindow(840,840,1440)); CHECK(!InWindow(839,840,1440));
  CHECK(InWindow(60,1320,240));
}

void test_force_close_window(){
  CHECK(ShouldForceClose(240,240,840)); CHECK(!ShouldForceClose(239,240,840));
  CHECK(ShouldForceClose(839,240,840)); CHECK(!ShouldForceClose(900,240,840));
}

void test_spread_pick_lot(){
  CHECK(SpreadOk(50,50)); CHECK(!SpreadOk(51,50));
  CHECK(PickSignal(1,-1)==1); CHECK(PickSignal(0,-1)==-1);
  CHECK(LotIsExact(0.1,0.1)); CHECK(!LotIsExact(0.2,0.1));
}

void test_stops(){
  double sl=0,tp=0;
  ComputeStops(1,2000.00,500,1000,sl,tp); NEAR(sl,1995.0); NEAR(tp,2010.0);
  ComputeStops(-1,2000.00,500,1000,sl,tp); NEAR(sl,2005.0); NEAR(tp,1990.0);
}

int main(){
  test_points_to_price(); test_trend(); test_rejection(); test_setup1();
  test_setup3_buy_at_support(); test_setup3_sell_at_resistance(); test_setup3_filter_blocks_without_trend();
  test_swings(); test_thai_minutes(); test_in_window_edges(); test_force_close_window();
  test_spread_pick_lot(); test_stops();
  if(g_fail){ std::printf("%d FAILED\n", g_fail); return 1; }
  std::printf("ALL PASS\n"); return 0;
}
