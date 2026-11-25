import { NavLink, Outlet } from "react-router";

export function AdminLayout() {
  return (
    <div className="wrap">
      <p className="eyebrow">Back office</p>
      <h1 style={{ marginTop: 6 }}>Admin</h1>
      <nav className="tabs">
        <NavLink to="/admin" end>Overview</NavLink>
        <NavLink to="/admin/movies">Movies</NavLink>
        <NavLink to="/admin/theatres">Theatres</NavLink>
        <NavLink to="/admin/customers">Customers</NavLink>
        <NavLink to="/admin/bookings">Bookings</NavLink>
        <NavLink to="/admin/notices">Notices</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
