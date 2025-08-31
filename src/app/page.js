"use client";

import Image from "next/image";
import React from 'react';
import './globals.css'
import { useState } from 'react'
import SearchBar from "./searchBar";
import PlayerSpotlights from "./playerSpotlights";
import Submit from "./submit/page";
import Dashboard from "./dashboard";
import { useRouter } from 'next/navigation';



export default function Home() {
  const router = useRouter();

  return (
    <div>
      {/* <Dashboard/>  MOVED TO LAYOUT.JS*/}
      <section> 
        <div className="flex flex-col justify-center items-center">
            <SearchBar/>
            {/* <PlayerSpotlights/> */}
        </div>
      </section>
    </div>
  );
}
