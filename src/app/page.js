"use client";

import Image from "next/image";
import React from 'react';
import './globals.css'
import { useState } from 'react'
import SearchBar from "./searchBar";
import Submit from "./submit/page";
import Dashboard from "./dashboard";
import { useRouter } from 'next/navigation';



export default function Home() {
  const router = useRouter();

  return (
    <div>
      {/* <Dashboard/>  MOVED TO LAYOUT.JS*/}
      <SearchBar/>

      <button
        onClick={() => router.push('/submit')}
        className="bg-blue-600 text-white py-2 px-4 rounded"
      >
        Go to Users Page
      </button>
    </div>
  );
}
