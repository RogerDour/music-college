// client/src/pages/Analytics.jsx
// ==============================
// Analytics Page
// ------------------------------
// Purpose:
//   - Provides admins/teachers/students with reporting and visualization tools.
//   - Displays KPIs, statistics, anomaly alerts, and charts based on lesson data.
//   - Includes filters (date range, teacher, student, course, bucket).
//   - Fetches data from analytics, users, courses, and alerts APIs.
// Features:
//   - Time-series line chart (lessons, approvals, attendance, ratings)
//   - Pie chart of lesson status breakdown
//   - KPIs and statistics panels
//   - Export data as CSV
//   - Auto-reload toggle & chart labels toggle
// ==============================

import { useEffect, useMemo, useState } from "react";
import { getOverview } from "../api/analytics";
import { listTeachers, listStudents } from "../api/users";
import { listCourses } from "../api/courses";
import { getAnomalyAlerts } from "../api/alerts";

// Recharts imports for data visualization
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  PieChart,
  Pie,
  LabelList,
  Cell,
  Brush,
} from "recharts";

// MUI imports for layout and UI
import {
  Box,
  Typography,
  Paper,
  Stack,
  CircularProgress,
  Grid,
  Alert,
  FormControlLabel,
  Switch,
} from "@mui/material";

import AnalyticsFilters from "../components/AnalyticsFilters"; // Filter bar component
import {
  COLORS,
  PIE_COLORS,
  mergeSeries,
  tooltipValueFormatter,
  rowsToCsv,
} from "../utils/analytics";

// ===== Helper component: render a metric line on chart =====
function MetricLine({
  yAxisId,
  dataKey,
  name,
  color,
  showLabels,
  labelFormatter,
  rows,
}) {
  return (
    <Line
      yAxisId={yAxisId}
      type="monotone"
      dataKey={dataKey}
      name={name}
      stroke={color}
      dot={!showLabels} // hide dots if labels are shown
    >
      {/* Show labels only when enabled & dataset is small */}
      {showLabels && rows.length <= 20 && (
        <LabelList
          dataKey={dataKey}
          position="top"
          formatter={labelFormatter}
        />
      )}
    </Line>
  );
}

export default function Analytics() {
  const role = (localStorage.getItem("role") || "").toLowerCase();

  /* ========= FILTERS ========= */
  const [from, setFrom] = useState(
    new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10) // default = 30 days ago
  );
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10)); // today
  const [bucket, setBucket] = useState("day"); // aggregation bucket (day/week/month)
  const [autoReload, setAutoReload] = useState(true); // auto reload toggle
  const [showLabels, setShowLabels] = useState(true); // show labels toggle

  /* ========= FILTER OPTIONS ========= */
  const [teachers, setTeachers] = useState([]); // list of teachers for dropdown
  const [courses, setCourses] = useState([]);   // list of courses
  const [students, setStudents] = useState([]); // list of students

  /* ========= SELECTED FILTER VALUES ========= */
  const [teacherId, setTeacherId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [studentId, setStudentId] = useState("");

  /* ========= DATA STATE ========= */
  const [loading, setLoading] = useState(false); // loading spinner
  const [err, setErr] = useState(null);          // error message
  const [res, setRes] = useState(null);          // analytics response data
  const [alerts, setAlerts] = useState([]);      // anomaly alerts

  // Derived: invalid date range check
  const invalidRange = useMemo(() => new Date(from) > new Date(to), [from, to]);

  /* ========= LOAD FILTER OPTIONS ON MOUNT ========= */
  useEffect(() => {
    if (role === "admin")
      listTeachers().then(setTeachers).catch(() => {});
    listCourses().then(setCourses).catch(() => {});
    listStudents().then(setStudents).catch(() => {});
  }, [role]);

  /* ========= LOAD ANALYTICS DATA ========= */
  const load = async () => {
    if (invalidRange) return;
    setLoading(true);
    setErr(null);
    try {
      // Fetch analytics overview (time-series, KPIs, stats)
      const data = await getOverview({
        from,
        to,
        bucket,
        teacherId: role === "admin" ? teacherId || undefined : undefined,
        courseId: courseId || undefined,
        studentId: studentId || undefined,
      });
      setRes(data);

      // Fetch anomaly alerts (attendance anomalies, etc.)
      const a = await getAnomalyAlerts({
        from,
        to,
        bucket,
        teacherId: role === "admin" ? teacherId || undefined : undefined,
        courseId: courseId || undefined,
      });
      setAlerts(a.alerts || []);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  };

  // Initial load
  useEffect(() => {
    load(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto reload on filter changes
  useEffect(() => {
    if (autoReload && !invalidRange) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, bucket, teacherId, courseId, studentId, autoReload]);

  /* ========= DERIVED DATA ========= */
  const rows = useMemo(() => (res ? mergeSeries(res.series) : []), [res]);
  const hasAnyData = rows.length > 0;

  // KPIs
  const lessonsTotal = res?.kpis?.lessonsTotal ?? 0;
  const approvalsTotal = res?.kpis?.approvalsTotal ?? 0;
  const attendanceAvgPct = res?.kpis?.attendanceAvg ?? null;

  // Stats
  const attStdPct =
    res?.stats?.attendance?.std != null
      ? Math.round(res.stats.attendance.std * 100)
      : null;
  const attCount = res?.stats?.attendance?.count ?? 0;
  const ratingAvg =
    res?.stats?.rating?.avg != null
      ? Number(res.stats.rating.avg).toFixed(1)
      : null;
  const ratingStd =
    res?.stats?.rating?.std != null
      ? Number(res.stats.rating.std).toFixed(2)
      : null;
  const ratingCount = res?.stats?.rating?.count ?? 0;

  // Pie chart breakdown (lesson statuses)
  const pieData = useMemo(() => {
    const bd = res?.statusBreakdown || {};
    return Object.entries(bd).map(([name, value]) => ({ name, value }));
  }, [res?.statusBreakdown]);

  /* ========= SERIES CONFIG FOR TIME-SERIES ========= */
  const seriesConfig = [
    {
      key: "lessons",
      name: "Lessons",
      color: COLORS.lessons,
      yAxisId: "counts",
      labelFormatter: (v) => v,
      legendFormat: (v) => `${v}`,
    },
    {
      key: "approvals",
      name: "Approvals",
      color: COLORS.approvals,
      yAxisId: "counts",
      labelFormatter: (v) => v,
      legendFormat: (v) => `${v}`,
    },
    {
      key: "attendance",
      name: "Attendance",
      color: COLORS.attendance,
      yAxisId: "att",
      labelFormatter: (v) => `${Math.round(v * 100)}%`,
      legendFormat: (v) => `${Math.round(v * 100)}%`,
    },
    {
      key: "rating",
      name: "Avg Rating",
      color: COLORS.rating,
      yAxisId: "rat",
      labelFormatter: (v) => Number(v).toFixed(1),
      legendFormat: (v) => v.toFixed(1),
    },
  ];

  // Helper: last non-null value for legend
  const lastValue = (key) => {
    for (let i = rows.length - 1; i >= 0; i--) {
      const v = rows[i]?.[key];
      if (v != null && !Number.isNaN(v)) return v;
    }
    return "—";
  };

  // Custom legend renderer
  const CustomLegend = () => (
    <Stack
      direction="row"
      spacing={3}
      justifyContent="center"
      sx={{ mt: 1, flexWrap: "wrap" }}
    >
      {seriesConfig.map((s) => (
        <Stack key={s.key} direction="row" spacing={1} alignItems="center">
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: 3,
              display: "inline-block",
              background: s.color,
            }}
          />
          <Typography variant="body2">
            {s.name}:{" "}
            <strong>
              {(() => {
                const v = lastValue(s.key);
                if (v === "—") return "—";
                try {
                  return s.legendFormat(v);
                } catch {
                  return v;
                }
              })()}
            </strong>
          </Typography>
        </Stack>
      ))}
    </Stack>
  );

  /* ========= EXPORT TO CSV ========= */
  const exportCsv = () => {
    const csv = rowsToCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const r = res?.range || { from, to, bucket };
    const name = `analytics_${String(r.from).slice(0, 10)}_${String(r.to).slice(0, 10)}_${r.bucket}.csv`;
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ========= CONFIG ARRAYS FOR UI ========= */
  const kpis = [
    { label: "Lessons (total)", value: lessonsTotal },
    { label: "Approvals (total)", value: approvalsTotal },
    {
      label: "Attendance (avg)",
      value: attendanceAvgPct == null ? "N/A" : `${attendanceAvgPct}%`,
    },
  ];

  const stats = [
    {
      label: "Avg Rating",
      value: ratingAvg == null ? "N/A" : `${ratingAvg} / 5`,
      sub: `${ratingCount} feedbacks`,
    },
    { label: "Rating Std Dev", value: ratingStd == null ? "N/A" : ratingStd },
    {
      label: "Attendance Std Dev",
      value: attStdPct == null ? "N/A" : `${attStdPct}%`,
      sub: `${attCount} completed lessons`,
    },
  ];

  /* ========= UI RENDER ========= */
  return (
    <Box sx={{ maxWidth: 1100, mx: "auto", p: 2 }}>
      <Typography variant="h5" sx={{ mb: 2 }}>
        Reports & Analytics
      </Typography>

      {/* Filters row (date range, teacher, course, etc.) */}
      <AnalyticsFilters
        role={role}
        from={from}
        to={to}
        bucket={bucket}
        setFrom={setFrom}
        setTo={setTo}
        setBucket={setBucket}
        teachers={teachers}
        teacherId={teacherId}
        setTeacherId={setTeacherId}
        courses={courses}
        courseId={courseId}
        setCourseId={setCourseId}
        students={students}
        studentId={studentId}
        setStudentId={setStudentId}
        loading={loading}
        invalidRange={invalidRange}
        onReload={load}
        onExportCsv={exportCsv}
        extraControls={
          <>
            <FormControlLabel
              control={
                <Switch
                  checked={autoReload}
                  onChange={(e) => setAutoReload(e.target.checked)}
                />
              }
              label="Auto reload"
            />
            <FormControlLabel
              control={
                <Switch
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                />
              }
              label="Show values on chart"
            />
          </>
        }
      />

      {/* Validation + error messages */}
      {invalidRange && (
        <Alert severity="warning">“From” must be before “To”.</Alert>
      )}
      {err && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {String(err)}
        </Alert>
      )}

      {/* Anomaly alerts */}
      {alerts?.length > 0 && (
        <Stack spacing={1} sx={{ my: 2 }}>
          {alerts.map((al, i) => (
            <Alert key={i} severity={al.severity || "info"}>
              {al.message}
            </Alert>
          ))}
        </Stack>
      )}

      {/* KPI row */}
      <Grid container spacing={2} sx={{ my: 2 }}>
        {kpis.map((k) => (
          <Grid item xs={12} sm={4} key={k.label}>
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="overline">{k.label}</Typography>
              <Typography variant="h5" sx={{ mt: 0.5 }}>
                {k.value}
              </Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>

      {/* Stats row */}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {stats.map((s) => (
          <Grid item xs={12} sm={4} key={s.label}>
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="overline">{s.label}</Typography>
              <Typography variant="h5" sx={{ mt: 0.5 }}>
                {s.value}
              </Typography>
              {s.sub && (
                <Typography variant="caption" color="text.secondary">
                  {s.sub}
                </Typography>
              )}
            </Paper>
          </Grid>
        ))}
      </Grid>

      {/* Time-series line chart */}
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Box sx={{ height: 380 }}>
          {loading ? (
            // Spinner while loading
            <Stack
              alignItems="center"
              justifyContent="center"
              sx={{ height: "100%" }}
            >
              <CircularProgress />
            </Stack>
          ) : hasAnyData ? (
            // Line chart with series
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="bucket" />
                <YAxis yAxisId="counts" allowDecimals={false} />
                <YAxis
                  yAxisId="att"
                  orientation="right"
                  domain={[0, 1]}
                  tickFormatter={(v) => `${Math.round(v * 100)}%`}
                />
                <YAxis yAxisId="rat" orientation="right" domain={[0, 5]} hide />
                <Tooltip formatter={tooltipValueFormatter} />
                <Legend content={<CustomLegend />} />

                {/* Render all configured series */}
                {seriesConfig.map((s) => (
                  <MetricLine
                    key={s.key}
                    yAxisId={s.yAxisId}
                    dataKey={s.key}
                    name={s.name}
                    color={s.color}
                    showLabels={showLabels}
                    labelFormatter={s.labelFormatter}
                    rows={rows}
                  />
                ))}

                <Brush dataKey="bucket" height={24} stroke="#ccc" />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            // No data message
            <Stack
              alignItems="center"
              justifyContent="center"
              sx={{ height: "100%" }}
            >
              <Typography color="text.secondary">
                No data for the selected range.
              </Typography>
            </Stack>
          )}
        </Box>
      </Paper>

      {/* Pie chart (status breakdown) */}
      <Paper variant="outlined" sx={{ p: 2, mt: 2, height: 300 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip />
            <Legend />
            <Pie
              data={pieData}
              dataKey="value"
              nameKey="name"
              label={({ name, percent }) =>
                `${name}: ${Math.round(percent * 100)}%`
              }
            >
              {pieData.map((_, idx) => (
                <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </Paper>
    </Box>
  );
}
