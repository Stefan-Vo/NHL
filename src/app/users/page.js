'use client'; // if using client-side fetch

import { useEffect, useState } from 'react';

export default function UsersPage() {
  const [users, setUsers] = useState([]);

  useEffect(() => {
    const getData = async () => { 
    try { 
    const res = await fetch('/api/users', {
      method: 'GET',
      headers: {
          'Content-Type': 'application/json',
      }
    });

    const data = await res.json();
    console.log('Retrieving from Database successful')
    console.log(data)
    setUsers(data)
    } catch (err){
    console.log('Error with getting from Datrabasee', err)
    }
  };
  getData()

  }, []);
  return (
    <div>
      <h1>Users:</h1>
      {users.length > 0 && (
              <ul className="space-y-2 bg-amber-200">
                {users.map((user) => (
                  <li key={user.id} className="border p-2 rounded">
                    <p><strong>Name:</strong> {user.name}</p>
                    <p><strong>Email:</strong> {user.email}</p>
                  </li>
                ))}
              </ul>
      )}
    </div>
  );
}