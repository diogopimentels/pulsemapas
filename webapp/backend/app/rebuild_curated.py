#!/usr/bin/env python3
"""Gera curated_pt.json cobrindo o acervo inteiro com glossário de oficina."""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "data" / "brasil_mapas.db"
GLOSSARY = ROOT / "data" / "glossary_pt.json"
CURATED_OUT = ROOT / "data" / "curated_pt.json"
CACHE = ROOT / "data" / "translations_pt.json"

# Frases / termos de oficina (mais longos primeiro). NÃO inclui artigos soltos.
GLOSSARY_PHRASES: list[tuple[str, str]] = [
    # —— frases compostas EN ——
    ("Unknown, right-click to contribute information", "Sem informação cadastrada"),
    ("Unknown, right-click to collaborate with information", "Sem informação cadastrada"),
    ("Unknown, right click to add new info", "Sem informação cadastrada"),
    ("Actuators and Sensors Associated with This Circuit", "Atuadores e sensores ligados a este circuito"),
    ("Associated Components and Sensors", "Componentes e sensores associados"),
    ("Main ECU Microcontroller", "microcontrolador principal da ECU"),
    ("Fuel Pump Relay Activation Signal", "sinal do relé da bomba de combustível"),
    ("Electronic Throttle Control Module (ETC Module)", "Módulo da borboleta eletrônica (ETC)"),
    ("Electronic Throttle Control Module", "Módulo da borboleta eletrônica (ETC)"),
    ("Intake Throttle Valve Position Sensor", "Sensor de posição da borboleta de admissão"),
    ("Clutch Pedal Position Sensor", "Sensor de posição do pedal de embreagem"),
    ("Low Fuel Pressure Sensor", "Sensor de baixa pressão de combustível"),
    ("Intake Air Temperature Sensor", "Sensor de temperatura do ar de admissão"),
    ("Fuel Pressure Regulating Valve", "Válvula reguladora de pressão de combustível"),
    ("Canister Purge Solenoid Valve", "Solenoide de purga do cânister"),
    ("Solenoid Valve for the Variable Valve Timing (VVT) Control System", "Solenoide do variador de fase (VVT)"),
    ("Variable Valve Timing (VVT)", "variador de fase (VVT)"),
    ("Variable Valve Timing", "variador de fase (VVT)"),
    ("Radiator Fan Relay 1", "Relé 1 do eletroventilador do radiador"),
    ("Radiator Fan Relay", "Relé do eletroventilador do radiador"),
    ("Cooling System Pump Relay", "Relé da bomba do sistema de arrefecimento"),
    ("Fuel Pump Relay", "Relé da bomba de combustível"),
    ("Fuel Pump Control Unit", "Módulo da bomba de combustível"),
    ("Radiator Fan Control Unit", "Módulo do eletroventilador do radiador"),
    ("EVAP Leak Detection Pump", "Bomba de detecção de vazamento do EVAP"),
    ("Heated Oxygen Sensor (Lambda Sensor)", "Sonda lambda aquecida"),
    ("Oxygen Sensor (Lambda Sensor)", "Sonda lambda (sensor de oxigênio)"),
    ("Boost Pressure Sensor", "Sensor de pressão do turbo (boost)"),
    ("Knock Sensor", "Sensor de detonação"),
    ("Engine Speed Sensor", "Sensor de rotação do motor"),
    ("Engine Speed Circuit", "Circuito de alimentação e sinal de rotação"),
    ("Power Supply and Engine Speed Circuit", "Circuito de alimentação e sinal de rotação"),
    ("Engine Input Sensors", "Sensores de entrada do motor"),
    ("Diagnostic Connector", "Conector de diagnóstico (OBD)"),
    ("Voltage Regulator", "Regulador de tensão"),
    ("Protection Diode", "Diodo de proteção"),
    ("Protection diode", "Diodo de proteção"),
    ("Ignition Coil", "Bobina de ignição"),
    ("RAM Memory", "Memória RAM"),
    ("Flash Memory", "Memória Flash"),
    ("Main Relay", "Relé principal"),
    ("Main Processor", "Processador principal"),
    ("BGA Processor", "Processador BGA"),
    ("Throttle Body Driver", "Driver do corpo de borboleta"),
    ("Electronic Throttle Driver", "Driver da borboleta eletrônica"),
    ("Ignition Coil IGBT Driver", "Driver IGBT da bobina de ignição"),
    ("Pulse manager for the positive and negative injector signals", "Driver de pulso dos sinais positivos e negativos dos injetores"),
    ("Pulse manager", "Driver de pulso dos injetores"),
    ("Pulse Manager", "Driver de pulso dos injetores"),
    ("Ceramic capacitor for high-frequency noise filtering", "Capacitor cerâmico — filtro de ruído de alta frequência"),
    ("Ceramic capacitor for noise filtering", "Capacitor cerâmico — filtro de ruído"),
    ("Ceramic capacitor to noise filtering", "Capacitor cerâmico — filtro de ruído"),
    ("Tantalum capacitor for voltage stabilization", "Capacitor de tântalo — estabilização de tensão"),
    ("Ceramic capacitor array to filter a wider range of frequencies", "Banco de capacitores cerâmicos — filtro de faixa ampla"),
    ("Capacitor-diode assembly, VBAT power input", "Conjunto capacitor-diodo — entrada de alimentação VBAT"),
    ("Capacitor-diode circuit, VBAT power input", "Circuito capacitor-diodo — entrada de alimentação VBAT"),
    ("Capacitor / diode circuit, VBAT power input", "Circuito capacitor-diodo — entrada de alimentação VBAT"),
    ("VBAT power input capacitor-diode circuit", "Circuito capacitor-diodo — entrada de alimentação VBAT"),
    ("Input power supply capacitor VBAT - Diode circuit", "Circuito capacitor-diodo — alimentação VBAT"),
    ("Capacitor/diode circuit - VBAT power", "Circuito capacitor-diodo — alimentação VBAT"),
    ("Diode Capacitor Circuit", "Circuito diodo-capacitor"),
    ("Idle throttle power supply filter capacitor", "Capacitor de filtro da alimentação da borboleta em marcha lenta"),
    ("Capacitor to assist injector firings", "Capacitor de auxílio ao disparo dos injetores"),
    ("Protection circuit capacitors", "Capacitores do circuito de proteção"),
    ("Metallized Polyester (PET) Capacitor - Protection", "Capacitor de poliéster metalizado (PET) — proteção"),
    ("Ceramic capacitor", "Capacitor cerâmico"),
    ("Electrolytic capacitor", "Capacitor eletrolítico"),
    ("Tantalum capacitor", "Capacitor de tântalo"),
    ("Tantalum capacitors", "Capacitores de tântalo"),
    ("Ceramic capacitors", "Capacitores cerâmicos"),
    ("Processor oscillator", "Oscilador do processador"),
    ("Processor Oscillator", "Oscilador do processador"),
    ("Processor - MCU", "Processador — MCU"),
    ("Individual injector unit for Cylinder", "Injetor individual do cilindro"),
    ("Individual injector unit", "Injetor individual"),
    ("Common Circuit for Cylinders", "Circuito comum dos cilindros"),
    ("Common Circuit of Units Cylinders", "Circuito comum dos cilindros"),
    ("Common Circuit for", "Circuito comum para"),
    ("K-line integrated circuit", "Circuito integrado da linha K"),
    ("Line K integrated circuit", "Circuito integrado da linha K"),
    ("The CAN protocol decoder functions to send and receive data packets for the CAN network",
     "Decodificador do protocolo CAN — envia e recebe pacotes na rede CAN"),
    ("controls the throttle motor according to accelerator demand",
     "controla o motor da borboleta conforme a demanda do acelerador"),
    ("BUK9460 Transistors, Common for Units", "Transistores BUK9460, comuns para as unidades"),
    ("IC 2802, common activator for units", "CI 2802, ativador comum das unidades"),
    ("Control relay main , sensors", "Relé principal de controle · sensores"),
    ("There are two main types of oxygen sensors", "Existem dois tipos principais de sonda lambda"),
    ("noise filtering", "filtro de ruído"),
    ("high-frequency", "alta frequência"),
    ("power supply", "alimentação"),
    ("Power Supply", "Alimentação"),
    ("power input", "entrada de alimentação"),
    ("VBAT power input", "entrada de alimentação VBAT"),
    ("control module", "módulo de controle"),
    ("Control Module", "Módulo de controle"),
    ("Engine module", "Módulo do motor"),
    ("Turbocharger", "Turbina (turbocompressor)"),
    ("Oxygen Sensor", "Sonda lambda"),
    ("Lambda Sensor", "Sonda lambda"),
    ("Alternator", "Alternador"),
    # —— ES ——
    ("Desconocido, clic derecho para agregar información", "Sem informação cadastrada"),
    ("Sensor de Posición de la Compuerta de Admisión", "Sensor de posição da borboleta de admissão"),
    ("Sensor de Posición del Pedal de Embrague", "Sensor de posição do pedal de embreagem"),
    ("Sensor de Baja Presión de Combustible", "Sensor de baixa pressão de combustível"),
    ("Sensor de Temperatura del Aire de Admisión", "Sensor de temperatura do ar de admissão"),
    ("Sensor de Oxígeno Calentado (Sensor Lambda)", "Sonda lambda aquecida"),
    ("Sensor de Oxígeno (Lambda)", "Sonda lambda"),
    ("Sensor de Oxígeno", "Sonda lambda"),
    ("Sensor de Detonación", "Sensor de detonação"),
    ("Sensor de Presión de Sobrealimentación", "Sensor de pressão do turbo (boost)"),
    ("Sensor de Velocidad del Motor", "Sensor de rotação do motor"),
    ("Sensores de Entrada del Motor", "Sensores de entrada do motor"),
    ("Válvula Reguladora de Presión de Combustible", "Válvula reguladora de pressão de combustível"),
    ("Módulo de Control Electrónico del Acelerador", "Módulo da borboleta eletrônica (ETC)"),
    ("Bobina de Encendido", "Bobina de ignição"),
    ("Diodo de Protección", "Diodo de proteção"),
    ("Relé de la Bomba de Combustible", "Relé da bomba de combustível"),
    ("Relé 1 del Ventilador del Radiador", "Relé 1 do eletroventilador do radiador"),
    ("Relé de la Bomba del Sistema de Refrigeración", "Relé da bomba do sistema de arrefecimento"),
    ("Electroválvula de Purga del Canister", "Solenoide de purga do cânister"),
    ("Electroválvula para el Sistema de Control de Fase Variable de Válvulas (VVT)",
     "Solenoide do variador de fase (VVT)"),
    ("Electroválvula para el Sistema de Control de Fase Variable de Válvulas",
     "Solenoide do variador de fase (VVT)"),
    ("Unidad de Control del Ventilador del Radiador", "Módulo do eletroventilador do radiador"),
    ("Unidad de Control de la Bomba de Combustible", "Módulo da bomba de combustível"),
    ("Bomba de Detección de Fugas del Sistema EVAP", "Bomba de detecção de vazamento do EVAP"),
    ("Conector de Diagnóstico", "Conector de diagnóstico (OBD)"),
    ("Regulador de Voltaje", "Regulador de tensão"),
    ("Procesador BGA", "Processador BGA"),
    ("Microcontrolador Principal de la ECU", "microcontrolador principal da ECU"),
    ("( Procesador de la ecu )", "Processador da ECU"),
    ("( Oscilador del procesador )", "Oscilador do processador"),
    ("Memoria RAM", "Memória RAM"),
    ("Actuadores y Sensores Asociados a Este Circuito", "Atuadores e sensores ligados a este circuito"),
    ("Componentes y Sensores Asociados", "Componentes e sensores associados"),
    ("Red CAN High/Low", "Rede CAN High/Low"),
    ("Comunicación con Otros Módulos de Control del Vehículo", "comunicação com os demais módulos"),
    ("Circuito de Alimentación y Velocidad del Motor", "Circuito de alimentação e sinal de rotação"),
    ("Turbocompresor", "Turbina (turbocompressor)"),
    ("condensador ceramico sin polaridad", "capacitor cerâmico sem polaridade"),
    ("condensador ceramico", "capacitor cerâmico"),
    ("condensador cerámico", "capacitor cerâmico"),
    ("capacitor ceramico", "capacitor cerâmico"),
    ("sin polaridad", "sem polaridade"),
    # —— pós-processamento PT genérico (Google) ——
    ("unidade de controle do motor", "ECU"),
    ("unidade de controle", "ECU"),
    ("módulo de controle do motor", "ECU"),
    ("corpo de aceleração", "corpo de borboleta"),
    ("válvula borboleta", "corpo de borboleta"),
    ("unidade injetora individual", "Injetor individual"),
    ("unidade injetora", "Injetor"),
    ("gerenciador de pulso", "Driver de pulso dos injetores"),
    ("clique com o botão direito", "clique com o direito"),
    ("sensor de oxigênio", "sonda lambda"),
    ("sensor de oxigénio", "sonda lambda"),
    ("regulador de voltagem", "regulador de tensão"),
    ("válvula solenoide", "solenoide"),
    ("válvula solenóide", "solenoide"),
    ("motorista de injeção de combustível", "Driver de injeção de combustível"),
    ("motorista de injeção", "Driver de injeção"),
    ("motorista do", "driver do"),
    ("motorista de", "driver de"),
    ("controlador de injeção de combustível", "Driver de injeção de combustível"),
    ("isolamento de alta tensão", "isolamento de alta tensão"),
    ("circuito de retorno do cilindro", "circuito de retorno do cilindro"),
    ("diodo de proteção do cilindro", "diodo de proteção do cilindro"),
    ("diodo de proteção para cilindros", "diodo de proteção dos cilindros"),
    ("Fuel Injection Driver", "Driver de injeção de combustível"),
    ("Fuel injection driver", "Driver de injeção de combustível"),
    ("Injection driver", "Driver de injeção"),
    ("Cylinder protection diode", "Diodo de proteção do cilindro"),
    ("Cylinder high voltage isolation", "Isolamento de alta tensão do cilindro"),
    ("Cylinder return circuit", "Circuito de retorno do cilindro"),
    ("high voltage isolation", "isolamento de alta tensão"),
    ("return circuit", "circuito de retorno"),
    ("chip de carneiro", "chip de RAM"),
    ("Chip de carneiro", "Chip de RAM"),
    ("chip de energia", "chip de alimentação"),
    ("Chip de energia", "Chip de alimentação"),
    ("chip de impulso", "chip de pulso"),
    ("Chip de impulso", "Chip de pulso"),
    ("chip driver de oxigênio", "driver da sonda lambda"),
    ("Chip driver de oxigênio e solenoide", "Driver da sonda lambda e solenoide"),
    ("Injeção de combustível e chip de impulso", "Chip de pulso da injeção de combustível"),
    ("Chip de driver de ignição", "Chip driver de ignição"),
    ("sense resistor", "resistor de sense"),
    ("Sense resistor", "Resistor de sense"),
    ("Fuel injection sense resistor", "Resistor de sense da injeção"),
    ("TVS diode protection", "Diodo TVS — proteção"),
    ("TVS diode", "Diodo TVS"),
    # —— curadoria Audi MED9.1 (exata) ——
    ("( Engine module , TTS 2.0 16V Turbo)", "Módulo do motor — TTS 2.0 16V Turbo"),
    ("Turbocompresor / Turbocharger", "Turbina (turbocompressor)"),
    ("Turbocompresor", "Turbina (turbocompressor)"),
    ("Turbocharger", "Turbina (turbocompressor)"),
    ("Sensor de Posición de la Compuerta de Admisión / Intake Throttle Valve Position Sensor",
     "Sensor de posição da borboleta de admissão"),
    ("Ignition Coil 14", "Bobina de ignição 1–4"),
    ("Bobina de Encendido 14", "Bobina de ignição 1–4"),
    ("BGA Processor (MPC56MZP56) / Main ECU Microcontroller",
     "Processador BGA (MPC56MZP56) — microcontrolador principal da ECU"),
    ("Procesador BGA (MPC56MZP56) / Microcontrolador Principal de la ECU.",
     "Processador BGA (MPC56MZP56) — microcontrolador principal da ECU"),
    ("Protection Diode (Fuel Pump Relay Activation Signal)",
     "Diodo de proteção (sinal do relé da bomba de combustível)"),
    ("Diodo de Protección (Señal de Activación del Relé de la Bomba de Combustible)",
     "Diodo de proteção (sinal do relé da bomba de combustível)"),
    ("CAN High/Low Network / Communication with Other Vehicle Control Modules",
     "Rede CAN High/Low — comunicação com os demais módulos"),
    ("Red CAN High/Low / Comunicación con Otros Módulos de Control del Vehículo.",
     "Rede CAN High/Low — comunicação com os demais módulos"),
    ("Terminal 30 / Terminal 15 / Main Relay", "Terminal 30 · Terminal 15 · Relé principal"),
    ("Heated Oxygen Sensor (Lambda Sensor) 2 / Sensor de Oxígeno Calentado (Sensor Lambda) 2",
     "Sonda lambda 2 aquecida (pós-catalisador)"),
    ("Oxygen Sensor (Lambda Sensor) 1", "Sonda lambda 1 (sensor de oxigênio)"),
    ("Sensor de Oxígeno (Lambda) 1.", "Sonda lambda 1 (sensor de oxigênio)"),
    ("Electronic Throttle Control Module (ETC Module)", "Módulo da borboleta eletrônica (ETC)"),
    ("Módulo de Control Electrónico del Acelerador.", "Módulo da borboleta eletrônica (ETC)"),
    ("válvula do acelerador de admissão", "borboleta de admissão"),
    ("válvula do acelerador", "borboleta"),
    ("Sensor de posição da válvula do acelerador de admissão", "Sensor de posição da borboleta de admissão"),
    ("sistema de resfriamento", "sistema de arrefecimento"),
    ("Relé do Ventilador do Radiador 1", "Relé 1 do eletroventilador do radiador"),
    ("Relé do Ventilador do Radiador", "Relé do eletroventilador do radiador"),
    ("ECU do ventilador do radiador", "Módulo do eletroventilador do radiador"),
    ("ECU da bomba de combustível", "Módulo da bomba de combustível"),
    ("Circuito de fonte de alimentação e velocidade do motor", "Circuito de alimentação e sinal de rotação"),
    ("Power Supply and Engine Speed Circuit / Circuito de Alimentación y Velocidad del Motor",
     "Circuito de alimentação e sinal de rotação"),
    ("Bomba de detecção de vazamento EVAP/bomba de detecção de vazamento sistema EVAP",
     "Bomba de detecção de vazamento do EVAP"),
    ("EVAP Leak Detection Pump / Bomba de Detección de Fugas del Sistema EVAP",
     "Bomba de detecção de vazamento do EVAP"),
    ("Electroválvula de Purga del Canister / Canister Purge Solenoid Valve",
     "Solenoide de purga do cânister"),
    ("Relé de la Bomba del Sistema de Refrigeración / Cooling System Pump Relay",
     "Relé da bomba do sistema de arrefecimento"),
    ("Sensor pins", "Pinos dos sensores"),
    ("Pines sensores", "Pinos dos sensores"),
    ("Pinos do atuador", "Pinos do atuador"),
    ("Pinos de comunicação", "Pinos de comunicação"),
    ("Throttle Stepper Motor Driver", "Driver do motor de passo da borboleta"),
    ("Borboleta Stepper Motor Driver", "Driver do motor de passo da borboleta"),
    ("Stepper Motor Driver", "Driver do motor de passo"),
]

# Nets (underscore) → rótulo de oficina
NET_MAP: dict[str, str] = {
    "Actuators_and_Sensors": "Atuadores e sensores",
    "Protection_Diode": "Diodo de proteção",
    "Knock_Sensor_1/2": "Sensor de detonação 1/2",
    "Engine_Input_Sensors": "Sensores de entrada do motor",
    "Ignition_Coil_14": "Bobina de ignição 1–4",
    "BGA_Processor": "Processador BGA",
    "RAM_Memory": "Memória RAM",
    "Components_and_Sensors": "Componentes e sensores",
    "CAN_High/Low_Network": "Rede CAN High/Low",
    "ETC_Module": "Módulo ETC (borboleta eletrônica)",
    "Fuel_Pressure": "Pressão de combustível",
    "Oxygen_Sensor": "Sonda lambda",
    "Intake_Throttle": "Borboleta de admissão",
    "Engine_Speed_Circuit": "Alimentação e sinal de rotação",
    "Processor_-_MCU": "Processador — MCU",
    "Processor_oscillator": "Oscilador do processador",
    "Processor_Oscillator": "Oscilador do processador",
    "GND": "Massa (GND)",
    "GND_ground": "Massa (GND)",
    "Electrolytic_capacitor": "Capacitor eletrolítico",
    "Electrolytic_capacitor_": "Capacitor eletrolítico",
    "Tantalum_capacitors": "Capacitores de tântalo",
    "Tantalum_capacitor": "Capacitor de tântalo",
    "Ceramic_capacitors": "Capacitores cerâmicos",
    "Flash_Memory": "Memória Flash",
    "Flash_memory": "Memória Flash",
    "Oscillator": "Oscilador",
    "oscillator": "Oscilador",
    "5V_Regulator": "Regulador 5V",
    "Voltage_regulator": "Regulador de tensão",
    "Voltage_Regulator": "Regulador de tensão",
    "voltage_regulator": "Regulador de tensão",
    "Main_relay": "Relé principal",
    "BATT": "Bateria (BATT)",
    "12v_batt": "Bateria 12V",
    "Pulse_manager": "Driver de pulso dos injetores",
    "pressure_sensor": "Sensor de pressão",
    "Injector_1": "Injetor 1",
    "Injector_2": "Injetor 2",
    "Injector_3": "Injetor 3",
    "Injector_4": "Injetor 4",
    "injector_1": "Injetor 1",
    "injector_2": "Injetor 2",
    "injector_3": "Injetor 3",
    "Processor": "Processador",
    "control_module": "Módulo de controle",
    "pedal_and_throttle": "Pedal e borboleta",
    "protection_diodes": "Diodos de proteção",
    "Protection_diodes": "Diodos de proteção",
    "diodes_for_protection": "Diodos de proteção",
    "noise_filtering": "Filtro de ruído",
    "Fuel_pump_relay": "Relé da bomba de combustível",
    "12v_out_relay": "Relé de saída 12V",
    "data_input": "Entrada de dados",
    "Damper": "Amortecedor / amortecimento",
    "Optocoupler": "Optoacoplador",
    "GND_Obturador": "Massa do obturador",
    "Fuel_Injection_driver": "Driver de injeção de combustível",
    "Fuel_injection_driver": "Driver de injeção de combustível",
    "fuel_injection_driver": "Driver de injeção de combustível",
    "Cylinder_protection_diode": "Diodo de proteção do cilindro",
    "Cylinder_high_voltage_isolation": "Isolamento de alta tensão do cilindro",
    "Cylinder_return_circuit": "Circuito de retorno do cilindro",
    "Fuel_injection_sense_resistor": "Resistor de sense da injeção",
    "TVS_diode_protection": "Diodo TVS — proteção",
}

# tokens de net (após split _)
NET_TOKENS: dict[str, str] = {
    "processor": "processador",
    "oscillator": "oscilador",
    "electrolytic": "eletrolítico",
    "capacitor": "capacitor",
    "capacitors": "capacitores",
    "tantalum": "tântalo",
    "ceramic": "cerâmico",
    "flash": "Flash",
    "memory": "memória",
    "voltage": "tensão",
    "regulator": "regulador",
    "main": "principal",
    "relay": "relé",
    "injector": "injetor",
    "injectors": "injetores",
    "pressure": "pressão",
    "sensor": "sensor",
    "sensors": "sensores",
    "pulse": "pulso",
    "manager": "driver",
    "protection": "proteção",
    "diode": "diodo",
    "diodes": "diodos",
    "fuel": "combustível",
    "pump": "bomba",
    "throttle": "borboleta",
    "pedal": "pedal",
    "control": "controle",
    "module": "módulo",
    "ignition": "ignição",
    "coil": "bobina",
    "oxygen": "sonda lambda",
    "knock": "detonação",
    "engine": "motor",
    "speed": "rotação",
    "circuit": "circuito",
    "intake": "admissão",
    "canister": "cânister",
    "purge": "purga",
    "solenoid": "solenoide",
    "radiator": "radiador",
    "fan": "eletroventilador",
    "cooling": "arrefecimento",
    "system": "sistema",
    "ground": "massa",
    "gnd": "GND",
    "batt": "bateria",
    "battery": "bateria",
    "noise": "ruído",
    "filtering": "filtragem",
    "data": "dados",
    "input": "entrada",
    "output": "saída",
    "out": "saída",
    "and": "e",
    "for": "para",
    "of": "de",
    "the": "",
    "mcu": "MCU",
    "ic": "CI",
    "step": "etapa",
    "injection": "injeção",
    "cylinder": "cilindro",
    "cylinders": "cilindros",
    "return": "retorno",
    "isolation": "isolamento",
    "high": "alta",
}


def apply_phrases(s: str) -> str:
    out = s
    for src, dst in GLOSSARY_PHRASES:
        if src.lower() in out.lower():
            # case-insensitive replace preserving occurrence spans
            out = re.sub(re.escape(src), dst, out, flags=re.IGNORECASE)
    return out


def prefer_half(text: str) -> str:
    if " / " not in text:
        return text
    parts = [p.strip() for p in text.split(" / ") if p.strip()]
    if len(parts) < 2 or all(len(p) <= 8 for p in parts):
        return text
    scored = []
    for p in parts:
        es = len(re.findall(r"\b(el|los|las|para|con|voltaje|desconocido|alimentaci[oó]n|clic|posición|presión)\b", p, re.I))
        en = len(re.findall(r"\b(the|and|with|for|voltage|unknown|click|sensor|valve)\b", p, re.I))
        # prefer Portuguese-looking (accents) then fewer foreign markers
        pt = len(re.findall(r"[ãõáéíóúâêôç]", p, re.I))
        scored.append((-pt, es + en, -len(p), p))
    scored.sort()
    return scored[0][3]


def collapse_dup(s: str) -> str:
    if "/" not in s:
        return s
    parts = [p.strip() for p in s.split("/") if p.strip()]
    if len(parts) >= 2 and all(len(p) >= 6 for p in parts):
        if len({p.lower() for p in parts}) == 1:
            return parts[0]
    return s


def polish(s: str) -> str:
    s = apply_phrases(s)
    s = collapse_dup(s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    s = re.sub(r"\s+([,.;:])", r"\1", s)
    # limpa restos de (  )
    s = re.sub(r"\(\s*\)", "", s)
    s = re.sub(r"\s{2,}", " ", s).strip(" .")
    if s.startswith("(") and s.endswith(")"):
        s = s[1:-1].strip()
    return s


def net_label(net: str) -> str | None:
    if not net or re.match(r"^net[_\d]", net, re.I):
        return None
    if net in NET_MAP:
        return NET_MAP[net]
    # humaniza underscores e passa pelo mesmo polish de texto
    human = re.sub(r"[_\-/]+", " ", net).strip()
    human = re.sub(r"\s{2,}", " ", human)
    if not human:
        return None
    # tenta cache/glossário sobre a forma humanizada
    s = human
    if human in cache_ref[0]:
        s = cache_ref[0][human]
    elif human.title() in cache_ref[0]:
        s = cache_ref[0][human.title()]
    s = polish(s)
    # se ainda ficou inglês demais, tokeniza
    if re.search(r"\b(the|and|with|for|voltage|sensor|driver|injector|cylinder|protection)\b", s, re.I):
        parts = re.split(r"\s+", human)
        out = []
        for p in parts:
            low = p.lower()
            if low in NET_TOKENS:
                tok = NET_TOKENS[low]
                if tok:
                    out.append(tok)
            else:
                out.append(p)
        s = " ".join(out)
        s = polish(s)
    if not s:
        return None
    return s[0].upper() + s[1:] if s else None


# referência mutável pro cache dentro de net_label
cache_ref: list[dict[str, str]] = [{}]


def main() -> None:
    cache: dict[str, str] = {}
    if CACHE.exists():
        cache = json.loads(CACHE.read_text(encoding="utf-8"))
    cache_ref[0] = cache

    # seed: curated atual (Audi)
    curated: dict[str, str] = {}
    if CURATED_OUT.exists():
        curated = json.loads(CURATED_OUT.read_text(encoding="utf-8"))
        curated.pop("_comment", None)

    # exact glossary keys
    for src, dst in GLOSSARY_PHRASES:
        curated[src] = dst
    for src, dst in NET_MAP.items():
        curated[src] = dst

    conn = sqlite3.connect(DB)
    texts: set[str] = set()
    nets: set[str] = set()
    for a, b, d, n in conn.execute("SELECT text, title, description, net FROM labels"):
        for t in (a, b, d):
            if t and str(t).strip():
                texts.add(str(t).strip())
        if n and str(n).strip():
            nets.add(str(n).strip())
    conn.close()

    skip = {
        "comentario", "comentário", "comment", "labelibrary", "not available",
        "não disponível", "-", "description", "descrição", "bloco", "pad",
    }
    placeholder = re.compile(
        r"^(?:ic\s+)?(?:t[ií]tulo|title|titulo)(?:\s*(?:ic|do\s+bloco))?[\s_]*\d+$"
        r"|^(?:block\s+)?title[\s_]*\d+$"
        r"|^t[ií]tulo\s+do\s+bloco[_\s]*\d+$"
        r"|^descri[cç][aã]o$"
        r"|^description$",
        re.I,
    )

    for raw in sorted(texts, key=len):
        if raw.lower() in skip or placeholder.match(raw):
            continue
        if "error 500" in raw.lower() or "server error" in raw.lower():
            continue
        # pipeline: prefer half → cache → polish (reprocessa tudo)
        s = prefer_half(raw)
        if s.startswith("(") and s.endswith(")"):
            s = s[1:-1].strip()
        if raw in cache:
            s = cache[raw]
        elif s in cache:
            s = cache[s]
        elif raw in curated and not (raw in {k for k, _ in GLOSSARY_PHRASES} or raw in NET_MAP):
            # já tinha curadoria; ainda aplica polish de oficina
            s = curated[raw]
        s = polish(s)
        # frases exatas do glossário vencem
        for src, dst in GLOSSARY_PHRASES:
            if raw == src or raw.lower() == src.lower():
                s = dst
                break
        if s and s.lower() not in skip and not placeholder.match(s):
            curated[raw] = s

    for net in sorted(nets):
        lab = net_label(net)
        if lab:
            curated[net] = lab
        elif net in curated:
            pass
        else:
            continue

    # força mapa de nets e frases exatas
    for src, dst in GLOSSARY_PHRASES:
        curated[src] = dst
    for src, dst in NET_MAP.items():
        curated[src] = dst

    # write glossary file (phrases only) for runtime
    gloss = {src: dst for src, dst in GLOSSARY_PHRASES}
    GLOSSARY.write_text(json.dumps(gloss, ensure_ascii=False, indent=2), encoding="utf-8")

    curated_out = {"_comment": "Curadoria PT-BR de oficina — gerada por rebuild_curated.py. Vence o cache genérico."}
    curated_out.update(dict(sorted(curated.items(), key=lambda kv: kv[0].lower())))
    CURATED_OUT.write_text(json.dumps(curated_out, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"curated: {len(curated)} → {CURATED_OUT}")
    print(f"glossary: {len(gloss)} → {GLOSSARY}")

    # amostra de qualidade
    samples = [
        "Knock Sensor 1/2",
        "Ceramic capacitor for noise filtering",
        "Pulse manager for the positive and negative injector signals",
        "Sensor de Oxígeno (Lambda) 1.",
        "Processor_-_MCU",
        "Fuel_pump_relay",
        "Unknown, right-click to contribute information",
    ]
    for s in samples:
        print(f"  {s!r} → {curated.get(s, net_label(s) if '_' in s else polish(prefer_half(s)))!r}")


if __name__ == "__main__":
    main()
