"use client";

import Image from "next/image";
import React from 'react';
import '../globals.css'
import { useState } from 'react'
import SearchBar from "../searchBar";

export default function Submit() {

    const [name, setName] = useState('')
    const [email, setEmail] = useState('')

    async function handleSubmit(e) {
        e.preventDefault(); // So page doesnt reload

        try{
            const res = await fetch('/api/users', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({name, email}),
            });

            if (!res.ok) throw new Error('Failed to submit');
            const data = await res.json();
            console.log('Sucessful', data);
            setName('');
            setEmail('');

        } catch (err) {
            console.error('Error', err);
        }
    }
    return (
    <div className="flex justify-center items-center h-screen">
    <div className="bg-white p-8 rounded shadow-md w-full max-w-sm">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <input
            type="text"
            placeholder="Name"
            value={name}
            onChange={e => setName(e.target.value)}
            required
            className="border p-2 rounded"
        />
        <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            className="border p-2 rounded"
        />
        <button type="submit" className="bg-blue-600 text-white py-2 rounded">
            Submit
        </button>
        </form>
    </div>
    </div>
    );
}
