import { Component, OnInit, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

interface Model {
  id: string;
  name: string;
  description?: string;
}

@Component({
  selector: 'app-model-selector',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="model-selector">
      <button (click)="toggleDropdown()" class="dropdown-toggle">
        {{ selectedModel?.name || 'Select Model' }}
        <span *ngIf="isExpanded">▼</span>
        <span *ngIf="!isExpanded">▼</span>
      </button>
      <div *ngIf="isExpanded" class="dropdown-menu">
        <div *ngFor="let model of models" (click)="selectModel(model)">
          <div class="model-option" [class.selected]="selectedModel?.id === model.id">
            {{ model.name }}
          </div>
        </div>
      </div>
    </div>
  `, 
  styles: [`
    .model-selector {
      position: relative;
      display: inline-block;
    }

    .dropdown-toggle {
      padding: 8px 12px;
      cursor: pointer;
      background-color: #f5f5f5;
      border: 1px solid #ccc;
      border-radius: 4px;
      font-size: 14px;
    }

    .dropdown-menu {
      display: none;
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      background-color: white;
      border: 1px solid #ccc;
      border-radius: 4px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      z-index: 1000;
    }

    .model-option {
      padding: 8px 12px;
      cursor: pointer;
    }

    .model-option:hover {
      background-color: #f0f0f0;
    }

    .model-option.selected {
      background-color: #e0e0e0;
    }

    .dropdown-menu[style*="display: block"] {
      display: block;
    }
  `]
})
export class ModelSelectorComponent implements OnInit {
  @Input() models: Model[] = [];
  @Input() selectedModelId?: string;
  @Output() modelSelected = new EventEmitter<Model>();

  isExpanded = false;
  selectedModel: Model | undefined;

  ngOnInit(): void {
    // Default to collapsed state
    this.isExpanded = false;
    
    if (this.selectedModelId) {
      const model = this.models.find(m => m.id === this.selectedModelId);
      if (model) {
        this.selectedModel = model;
      }
    }
  }

  toggleDropdown(): void {
    this.isExpanded = !this.isExpanded;
  }

  selectModel(model: Model): void {
    this.selectedModel = model;
    this.modelSelected.emit(model);
    this.isExpanded = false;
  }
}